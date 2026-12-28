import type { LevelConfig } from "../content/levels";
import { getSoundscape, type Detail, type Soundscape } from "./soundscapes";

const MASTER_VOLUME = 0.5;

const between = (low: number, high: number) => low + Math.random() * (high - low);
const pick = <T>(items: T[]) => items[Math.floor(Math.random() * items.length)];

/** One garden's continuous sound. Fades out as a whole when the garden changes. */
interface Ambience {
  output: GainNode;
  sources: AudioScheduledSourceNode[];
  timers: Set<number>;
}

export class AudioEngine {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private reverb: ConvolverNode | null = null;
  private breathGain: GainNode | null = null;
  private breathFilter: BiquadFilterNode | null = null;
  private noise: AudioBuffer | null = null;
  private ambience: Ambience | null = null;
  private soundscape: Soundscape = getSoundscape(1);
  private root = 174;
  private muted = false;

  /** Never blocks or throws: the game must start even when sound is unavailable. */
  start() {
    if (!this.context) {
      try {
        this.context = new AudioContext();
      } catch {
        return;
      }
      this.buildMixer(this.context);
    }
    this.resume();
  }

  suspend() {
    this.context?.suspend().catch(() => {});
  }

  resume() {
    this.context?.resume().catch(() => {});
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    if (this.context && this.master) {
      this.master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, this.context.currentTime, 0.08);
    }
  }

  private buildMixer(context: AudioContext) {
    // Many lights can ring at once; the limiter keeps that soft.
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.ratio.value = 8;
    limiter.connect(context.destination);
    this.master = context.createGain();
    this.master.gain.value = this.muted ? 0 : MASTER_VOLUME;
    this.master.connect(limiter);

    const seconds = 3.6;
    const impulse = context.createBuffer(2, context.sampleRate * seconds, context.sampleRate);
    for (let channel = 0; channel < 2; channel += 1) {
      const data = impulse.getChannelData(channel);
      let smooth = 0;
      for (let index = 0; index < data.length; index += 1) {
        // Echoes lose their high notes first.
        smooth += (Math.random() * 2 - 1 - smooth) * 0.35;
        data[index] = smooth * (1 - index / data.length) ** 3;
      }
    }
    this.reverb = context.createConvolver();
    this.reverb.buffer = impulse;
    this.reverb.connect(this.master);

    this.noise = context.createBuffer(1, context.sampleRate * 5, context.sampleRate);
    const samples = this.noise.getChannelData(0);
    for (let index = 0; index < samples.length; index += 1) samples[index] = Math.random() * 2 - 1;
    // Blend the end into the start, so that the loop has no audible seam.
    const seam = Math.floor(context.sampleRate * 0.2);
    for (let index = 0; index < seam; index += 1) {
      const mix = index / seam;
      const end = samples.length - seam + index;
      samples[end] = samples[end] * (1 - mix) + samples[index] * mix;
    }

    // The player's own breath: a soft rush of air.
    const breath = context.createBufferSource();
    breath.buffer = this.noise;
    breath.loop = true;
    this.breathFilter = context.createBiquadFilter();
    this.breathFilter.type = "bandpass";
    this.breathFilter.frequency.value = 420;
    this.breathFilter.Q.value = 0.9;
    this.breathGain = context.createGain();
    this.breathGain.gain.value = 0;
    breath.connect(this.breathFilter).connect(this.breathGain).connect(this.master);
    breath.start();
  }

  /** Connects a sound both directly and through the reverb of the garden. */
  private send(node: AudioNode, destination: AudioNode | null = this.master) {
    if (!this.context || !destination || !this.reverb) return;
    node.connect(destination);
    const wet = this.context.createGain();
    wet.gain.value = this.soundscape.space;
    node.connect(wet).connect(this.reverb);
  }

  // ------------------------------------------------------------ ambience

  setLevel(config: LevelConfig) {
    if (!this.context || !this.master || !this.noise) return;
    this.stopAmbience();
    const { context } = this;
    const now = context.currentTime;
    const scape = getSoundscape(config.id);
    this.soundscape = scape;
    this.root = config.frequency;

    const output = context.createGain();
    output.gain.value = 0;
    output.gain.setTargetAtTime(1, now, 1.6);
    output.connect(this.master);
    const ambience: Ambience = { output, sources: [], timers: new Set() };
    this.ambience = ambience;

    // A chord whose voices swell at different speeds.
    scape.chord.forEach((semitones, index) => {
      const voice = context.createGain();
      voice.gain.value = 0.05 / (1 + index * 0.35);
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 620 + index * 160;
      filter.connect(voice).connect(output);
      for (const detune of [-5, 5]) {
        const oscillator = context.createOscillator();
        oscillator.type = index ? "sine" : "triangle";
        oscillator.frequency.value = (this.root / 2) * 2 ** (semitones / 12);
        oscillator.detune.value = detune;
        oscillator.connect(filter);
        oscillator.start();
        ambience.sources.push(oscillator);
      }
      this.addSway(ambience, voice.gain, voice.gain.value * 0.45, 13 + index * 5.3);
    });

    const air = context.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    const airFilter = context.createBiquadFilter();
    airFilter.type = scape.air.type;
    airFilter.frequency.value = scape.air.frequency;
    airFilter.Q.value = scape.air.q;
    const airGain = context.createGain();
    airGain.gain.value = scape.air.gain;
    air.connect(airFilter).connect(airGain).connect(output);
    air.start();
    ambience.sources.push(air);
    this.addSway(ambience, airFilter.frequency, scape.air.sway, scape.air.period);
    this.addSway(ambience, airGain.gain, scape.air.gain * 0.5, scape.air.period * 1.7);

    this.repeat(ambience, scape.detail.every, () => this.playDetail(scape.detail.kind, output));
    // A melody that never hurries.
    this.repeat(ambience, [3.5, 8], () => {
      this.bell(pick(scape.scale), 0.045, 0, output);
      if (Math.random() < 0.4) this.bell(pick(scape.scale), 0.032, between(0.5, 1.1), output);
    });
  }

  /** Fades the garden's sound away, for example when returning to the menu. */
  stopAmbience() {
    if (!this.context || !this.ambience) return;
    const { output, sources, timers } = this.ambience;
    this.ambience = null;
    const now = this.context.currentTime;
    timers.forEach((timer) => clearTimeout(timer));
    timers.clear();
    output.gain.cancelScheduledValues(now);
    output.gain.setTargetAtTime(0, now, 0.6);
    // Long enough for the fade to become inaudible; an earlier stop clicks.
    for (const source of sources) source.stop(now + 4);
  }

  /** The garden stays audible during a break, only further away. */
  setPaused(paused: boolean) {
    if (!this.context || !this.ambience) return;
    this.ambience.output.gain.setTargetAtTime(paused ? 0.4 : 1, this.context.currentTime, 0.5);
  }

  private addSway(ambience: Ambience, target: AudioParam, amount: number, period: number) {
    const { context } = this;
    if (!context) return;
    const wave = context.createOscillator();
    const depth = context.createGain();
    wave.frequency.value = 1 / period;
    depth.gain.value = amount;
    wave.connect(depth).connect(target);
    wave.start();
    ambience.sources.push(wave);
  }

  private repeat(ambience: Ambience, [low, high]: [number, number], play: () => void) {
    const schedule = () => {
      const timer = window.setTimeout(() => {
        ambience.timers.delete(timer);
        // A sleeping context would collect the sounds and play them all at once.
        if (this.context?.state === "running" && !this.muted) play();
        schedule();
      }, between(low, high) * 1000);
      ambience.timers.add(timer);
    };
    schedule();
  }

  private playDetail(kind: Detail, output: AudioNode) {
    if (kind === "bird") {
      const start = between(2100, 3100);
      const notes = Math.ceil(between(1, 4));
      for (let index = 0; index < notes; index += 1) {
        const from = start * between(0.9, 1.15);
        this.glide(from, from * between(0.8, 1.25), 0.09, 0.011, index * 0.15, output);
      }
    } else if (kind === "bubble") {
      const from = between(240, 620);
      this.glide(from, from * 2.1, between(0.07, 0.16), 0.035, 0, output);
    } else if (kind === "drip") {
      const from = between(700, 1500);
      this.glide(from, from * 0.72, 0.07, 0.04, 0, output);
    } else if (kind === "chime") {
      this.glide(this.root * 2 ** (3 + pick(this.soundscape.scale) / 12), null, 1.8, 0.012, 0, output);
    } else if (kind === "cricket") {
      const pitch = between(3600, 4200);
      for (let index = 0; index < 7; index += 1) this.glide(pitch, null, 0.035, 0.005, index * 0.062, output);
    } else {
      this.crackle(output);
    }
  }

  private crackle(output: AudioNode) {
    if (!this.context || !this.noise) return;
    const now = this.context.currentTime;
    const source = this.context.createBufferSource();
    source.buffer = this.noise;
    const filter = this.context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = between(900, 2600);
    filter.Q.value = 2.5;
    const gain = this.context.createGain();
    gain.gain.setValueAtTime(between(0.02, 0.07), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    source.connect(filter).connect(gain).connect(output);
    source.start(now, between(0, 4), 0.06);
  }

  /** A sine that slides from one pitch to another and dies away. */
  private glide(from: number, to: number | null, length: number, volume: number, delay: number, output: AudioNode) {
    if (!this.context) return;
    const start = this.context.currentTime + delay;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.frequency.setValueAtTime(from, start);
    if (to) oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + Math.min(0.02, length * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
    oscillator.connect(gain);
    this.send(gain, output);
    oscillator.start(start);
    oscillator.stop(start + length + 0.05);
  }

  // ------------------------------------------------------------ playing

  private bell(semitones: number, volume: number, delay = 0, output: AudioNode | null = this.master) {
    if (!this.context) return;
    const { partials, decay, octave } = this.soundscape.bell;
    const start = this.context.currentTime + delay;
    const pitch = this.root * 2 ** (octave + semitones / 12);
    for (const [ratio, strength] of partials) {
      const length = decay / ratio ** 0.6;
      const oscillator = this.context.createOscillator();
      const gain = this.context.createGain();
      oscillator.frequency.value = pitch * ratio;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume * strength, start + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
      oscillator.connect(gain);
      this.send(gain, output);
      oscillator.start(start);
      oscillator.stop(start + length + 0.05);
    }
  }

  setBreathing(inhaling: boolean) {
    if (!this.context || !this.breathGain || !this.breathFilter) return;
    const now = this.context.currentTime;
    // In: slowly brighter. Out: a short swell that sinks away.
    this.breathGain.gain.cancelScheduledValues(now);
    this.breathFilter.frequency.cancelScheduledValues(now);
    if (inhaling) {
      this.breathGain.gain.setTargetAtTime(0.055, now, 0.9);
      this.breathFilter.frequency.setTargetAtTime(980, now, 1.8);
    } else {
      this.breathGain.gain.setTargetAtTime(0.07, now, 0.12);
      this.breathGain.gain.setTargetAtTime(0, now + 0.35, 0.7);
      this.breathFilter.frequency.setTargetAtTime(330, now, 0.6);
    }
  }

  /** `count` is how many lights are carried (capture) or released. */
  chime(kind: "capture" | "release" | "pulse" | "deepBreath" | "phase" | "complete", count = 1) {
    if (!this.context || this.muted) return;
    const { scale } = this.soundscape;
    const note = (step: number) => scale[step % (scale.length - 1)] + 12 * Math.floor(step / (scale.length - 1));
    if (kind === "capture") {
      // Every light in the same breath sings one step higher.
      this.bell(note(Math.min(count - 1, 8)), 0.12);
    } else if (kind === "release") {
      for (let index = 0; index < Math.min(count, 8); index += 1) this.bell(note(index), 0.1, 0.1 + index * 0.13);
    } else if (kind === "pulse") {
      this.bell(-12, 0.16);
      this.bell(-5, 0.09, 0.12);
    } else if (kind === "deepBreath") {
      this.bell(-12, 0.1);
    } else if (kind === "phase") {
      [0, 2, 4].forEach((step, index) => this.bell(note(step), 0.09, 0.5 + index * 0.24));
    } else {
      [0, 1, 2, 3, 4, 5, 7].forEach((step, index) => this.bell(note(step), 0.11, 0.4 + index * 0.2));
      this.bell(-12, 0.15, 0.4);
    }
  }
}
