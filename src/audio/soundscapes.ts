/** What each garden sounds like. AudioEngine plays these with oscillators and noise only. */
export interface Soundscape {
  /** Semitones above the garden's own note. Everything melodic is picked from here. */
  scale: number[];
  /** Semitones of the soft chord that lies underneath. */
  chord: number[];
  /** Filtered noise: wind, water or the air of a cave. */
  air: { type: BiquadFilterType; frequency: number; q: number; gain: number; sway: number; period: number };
  /** Small sounds of the place, and the time between them in seconds. */
  detail: { kind: Detail; every: [number, number] };
  /** The bell that plays the melody. Partials are [ratio, strength]. */
  bell: { partials: [number, number][]; decay: number; octave: number };
  /** Share of the sound that goes into the reverb. */
  space: number;
}

export type Detail = "bird" | "bubble" | "drip" | "chime" | "cricket" | "crackle";

const SOUNDSCAPES: Record<number, Soundscape> = {
  // Morning breeze and distant birds.
  1: {
    scale: [0, 2, 4, 7, 9, 12],
    chord: [0, 7, 12],
    air: { type: "bandpass", frequency: 520, q: 0.5, gain: 0.05, sway: 240, period: 11 },
    detail: { kind: "bird", every: [2.5, 7] },
    bell: { partials: [[1, 1], [2, 0.32], [3, 0.1]], decay: 2.4, octave: 2 },
    space: 0.35,
  },
  // Under the surface: a dark rumble and rising bubbles.
  2: {
    scale: [0, 2, 5, 7, 9, 12],
    chord: [0, 5, 12],
    air: { type: "lowpass", frequency: 260, q: 0.8, gain: 0.17, sway: 120, period: 14 },
    detail: { kind: "bubble", every: [0.7, 2.8] },
    bell: { partials: [[1, 1], [1.5, 0.2], [2, 0.16]], decay: 3.4, octave: 1 },
    space: 0.55,
  },
  // A stone vault: drops of water with a long echo.
  3: {
    scale: [0, 3, 5, 7, 10, 12],
    chord: [0, 7, 15],
    air: { type: "bandpass", frequency: 210, q: 0.7, gain: 0.12, sway: 60, period: 17 },
    detail: { kind: "drip", every: [0.9, 3.6] },
    bell: { partials: [[1, 1], [2.01, 0.4], [4.1, 0.1]], decay: 2.8, octave: 1 },
    space: 0.7,
  },
  // Cold, whistling wind and glass.
  4: {
    scale: [0, 2, 3, 7, 10, 12],
    chord: [0, 7, 14],
    air: { type: "bandpass", frequency: 680, q: 3.2, gain: 0.075, sway: 330, period: 9 },
    detail: { kind: "chime", every: [2.2, 6] },
    bell: { partials: [[1, 1], [2.76, 0.32], [5.4, 0.1]], decay: 3.6, octave: 2 },
    space: 0.6,
  },
  // A summer night in the grass.
  5: {
    scale: [0, 2, 4, 6, 9, 12],
    chord: [0, 7, 16],
    air: { type: "bandpass", frequency: 380, q: 0.6, gain: 0.05, sway: 130, period: 15 },
    detail: { kind: "cricket", every: [1.4, 4.5] },
    bell: { partials: [[1, 1], [3, 0.2], [6.2, 0.06]], decay: 1.9, octave: 1 },
    space: 0.45,
  },
  // Warm bowls and quiet embers.
  6: {
    scale: [0, 4, 5, 7, 11, 12],
    chord: [0, 4, 7, 12],
    air: { type: "lowpass", frequency: 340, q: 0.4, gain: 0.08, sway: 90, period: 13 },
    detail: { kind: "crackle", every: [0.25, 1.5] },
    bell: { partials: [[1, 1], [2.71, 0.34], [5.15, 0.12]], decay: 5, octave: 0 },
    space: 0.5,
  },
};

export const getSoundscape = (id: number): Soundscape => SOUNDSCAPES[id] ?? SOUNDSCAPES[1];
