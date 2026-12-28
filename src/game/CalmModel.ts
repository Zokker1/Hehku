import { getLevels, type KnotKind, type LevelConfig, type Phase } from "../content/levels";
import { STRINGS, type Lang } from "../content/i18n";
import { mulberry32 } from "../random";

export type GameMode = "menu" | "playing" | "paused" | "levelComplete" | "journeyComplete";

export interface Point {
  x: number;
  y: number;
}

export interface KnotState extends Point {
  id: number;
  kind: KnotKind;
  vx: number;
  vy: number;
  phase: number;
  alive: boolean;
  soothed: number;
  /** Seconds since the thread appeared. */
  age: number;
}

export interface Blossom extends Point {
  id: number;
  open: boolean;
}

export interface CalmEvent {
  type: "capture" | "release" | "pulse" | "echo" | "phase" | "deepBreath" | "levelComplete";
  x?: number;
  y?: number;
  /** Where an echo travels to. */
  toX?: number;
  toY?: number;
  count?: number;
}

export interface ActionFrame {
  moveX: number;
  moveY: number;
  pointerTarget: Point | null;
  inhaling: boolean;
  pulse: boolean;
}

export interface CalmState {
  mode: GameMode;
  levelIndex: number;
  elapsed: number;
  player: Point & { vx: number; vy: number };
  knots: KnotState[];
  blossoms: Blossom[];
  phase: number;
  /** Free mode: no goal, lights keep coming and flowers grow where they are released. */
  free: boolean;
  /** Length of the current breath in seconds. */
  breathTime: number;
  carried: number;
  inhaling: boolean;
  aura: number;
  stillness: number;
  pulseCooldown: number;
}

const WORLD = { width: 1280, height: 720, marginX: 100, marginY: 105 };
const FREE_KNOTS = 7;
export const FREE_FLOWER_LIMIT = 40;
/** Shy threads flee above this speed. Breathing in slows the player to just below it. */
export const SHY_SPEED = 241;
export const DEEP_BREATH_SECONDS = 3.2;

export class CalmModel {
  state: CalmState;
  config: LevelConfig;
  lang: Lang = "fi";
  private events: CalmEvent[] = [];
  private lastInhaling = false;
  private random = mulberry32(1);
  private nextId = 0;
  private spawnTimer = 0;

  constructor(lang: Lang = "fi") {
    this.lang = lang;
    this.config = getLevels(lang)[0];
    this.state = this.createState(0);
  }

  setLang(lang: Lang) {
    if (this.lang === lang) return;
    this.lang = lang;
    const levelIndex = this.state.levelIndex;
    this.events = [];
    this.lastInhaling = false;
    this.state = this.createState(levelIndex);
    // Kielenvaihto kesken pelin palauttaa tason alkuun rauhallisesti;
    // kuuntelija lataa sen uudelleen sceneen (ks. main.ts).
  }

  private createState(levelIndex: number, free = false, garden: Point[] = []): CalmState {
    this.config = getLevels(this.lang)[levelIndex];
    this.random = mulberry32(this.config.seed);
    this.nextId = 0;
    this.spawnTimer = 0;
    const player = { x: WORLD.width / 2, y: WORLD.height / 2, vx: 0, vy: 0 };

    return {
      mode: "menu",
      levelIndex,
      elapsed: 0,
      player,
      knots: free
        ? this.createKnots({ count: FREE_KNOTS, kinds: this.freeKinds() }, player)
        : this.createKnots(this.config.phases[0], player),
      blossoms: free
        ? garden.slice(-FREE_FLOWER_LIMIT).map(({ x, y }) => ({ id: (this.nextId += 1), x, y, open: true }))
        : this.createBuds(),
      phase: 0,
      free,
      breathTime: 0,
      carried: 0,
      inhaling: false,
      aura: 120,
      stillness: 0,
      pulseCooldown: 0,
    };
  }

  private freeKinds() {
    return Array.from(new Set(this.config.phases.flatMap((phase) => phase.kinds)));
  }

  private createKnots({ count, kinds }: Phase, player: Point): KnotState[] {
    const { random } = this;
    const turn = random() * Math.PI * 2;
    return Array.from({ length: count }, (_, index) => {
      const place = () => {
        const angle = turn + (index / count) * Math.PI * 2 + random() * 0.7;
        const radius = 170 + random() * 300;
        return {
          x: WORLD.width / 2 + Math.cos(angle) * radius,
          y: WORLD.height / 2 + Math.sin(angle) * radius * 0.6,
        };
      };
      // New lights never appear right on top of the player.
      let spot = place();
      for (let attempt = 0; attempt < 6 && Math.hypot(spot.x - player.x, spot.y - player.y) < 170; attempt += 1) {
        spot = place();
      }
      return {
        id: (this.nextId += 1),
        kind: kinds[index % kinds.length],
        ...spot,
        vx: (random() - 0.5) * 10,
        vy: (random() - 0.5) * 10,
        phase: random() * Math.PI * 2,
        alive: true,
        soothed: 0,
        age: 0,
      };
    });
  }

  /** Two loose rings around the garden, in mixed order so that flowers open here and there. */
  private createBuds(): Blossom[] {
    const { goal } = this.config;
    const buds = Array.from({ length: goal }, (_, index) => {
      const angle = (index / goal) * Math.PI * 2 - Math.PI / 2;
      const inner = index % 2;
      return {
        x: 640 + Math.cos(angle) * (505 - inner * 105),
        y: 356 + Math.sin(angle) * (250 - inner * 58),
      };
    });
    for (let index = buds.length - 1; index > 0; index -= 1) {
      const other = Math.floor(this.random() * (index + 1));
      [buds[index], buds[other]] = [buds[other], buds[index]];
    }
    return buds.map((spot) => ({ id: (this.nextId += 1), ...spot, open: false }));
  }

  loadLevel(levelIndex: number, free = false, garden: Point[] = []) {
    this.events = [];
    this.lastInhaling = false;
    const count = getLevels(this.lang).length;
    this.state = this.createState(Math.max(0, Math.min(count - 1, levelIndex)), free, garden);
    this.state.mode = "playing";
  }

  setMode(mode: GameMode) {
    this.state.mode = mode;
  }

  update(dt: number, input: ActionFrame) {
    const state = this.state;
    if (state.mode !== "playing") return;

    const safeDt = Math.min(dt, 1 / 30);
    state.elapsed += safeDt;
    state.pulseCooldown = Math.max(0, state.pulseCooldown - safeDt);

    const player = state.player;
    const keyboardMoving = Math.abs(input.moveX) + Math.abs(input.moveY) > 0;
    let desiredVx = 0;
    let desiredVy = 0;

    // Breathing in makes every movement gentler.
    const calm = input.inhaling ? 0.8 : 1;
    if (keyboardMoving) {
      const length = Math.hypot(input.moveX, input.moveY) || 1;
      desiredVx = (input.moveX / length) * 300 * calm;
      desiredVy = (input.moveY / length) * 300 * calm;
    } else if (input.pointerTarget) {
      const dx = input.pointerTarget.x - player.x;
      const dy = input.pointerTarget.y - player.y;
      const distance = Math.hypot(dx, dy);
      const speed = Math.min(300, distance * 2.8) * calm;
      if (distance > 7) {
        desiredVx = (dx / distance) * speed;
        desiredVy = (dy / distance) * speed;
      }
    }

    const ease = 1 - Math.exp(-safeDt * 6.5);
    player.vx += (desiredVx - player.vx) * ease;
    player.vy += (desiredVy - player.vy) * ease;
    player.x = Math.max(WORLD.marginX, Math.min(WORLD.width - WORLD.marginX, player.x + player.vx * safeDt));
    player.y = Math.max(WORLD.marginY, Math.min(WORLD.height - WORLD.marginY, player.y + player.vy * safeDt));

    const speed = Math.hypot(player.vx, player.vy);
    state.stillness = speed < 12 ? Math.min(4, state.stillness + safeDt) : Math.max(0, state.stillness - safeDt * 2);
    state.inhaling = input.inhaling;

    const baseAura = this.config.id >= 2 ? 188 : 164;
    const stillnessBonus = this.config.id >= 3 ? Math.min(55, Math.max(0, state.stillness - 1.2) * 25) : 0;
    // A long breath keeps reaching further.
    state.breathTime = input.inhaling ? state.breathTime + safeDt : this.lastInhaling ? state.breathTime : 0;
    const depth = Math.min(1, state.breathTime / 6);
    const targetAura = input.inhaling ? baseAura + depth * 60 + stillnessBonus : 110 + stillnessBonus * 0.5;
    state.aura += (targetAura - state.aura) * (1 - Math.exp(-safeDt * 2.8));

    if (input.pulse && this.config.id >= 3 && state.pulseCooldown <= 0) {
      state.pulseCooldown = Math.max(5.5, 9 - this.config.id * 0.5);
      this.events.push({ type: "pulse", x: player.x, y: player.y });
      for (const knot of state.knots) {
        if (!knot.alive) continue;
        const distance = Math.hypot(knot.x - player.x, knot.y - player.y);
        if (distance < 370) {
          knot.soothed = 3.2;
          const strength = (1 - distance / 370) * 85;
          knot.vx += ((player.x - knot.x) / Math.max(distance, 1)) * strength;
          knot.vy += ((player.y - knot.y) / Math.max(distance, 1)) * strength;
        }
      }
    }

    for (const knot of state.knots) {
      if (!knot.alive) continue;
      knot.soothed = Math.max(0, knot.soothed - safeDt);
      knot.age += safeDt;

      const dx = player.x - knot.x;
      const dy = player.y - knot.y;
      const distance = Math.max(1, Math.hypot(dx, dy));
      const driftScale = knot.soothed > 0 ? 0.28 : 1;
      const current = Math.sin(state.elapsed * 0.65 + knot.phase);
      knot.vx += Math.cos(knot.phase * 1.7 + state.elapsed * 0.23) * 3.4 * driftScale * safeDt;
      knot.vy += current * 4.2 * driftScale * safeDt;

      if (this.config.current > 0) {
        // The current turns slowly, and grows with every phase.
        const flow = this.config.current * (1 + state.phase * 0.6) * driftScale;
        knot.vx += Math.cos(state.elapsed * 0.16) * flow * safeDt;
        knot.vy += Math.sin(state.elapsed * 0.23 + knot.y * 0.006) * flow * 0.5 * safeDt;
      }

      if (knot.kind === "orbit") {
        knot.vx += (-dy / distance) * 4.6 * safeDt;
        knot.vy += (dx / distance) * 4.6 * safeDt;
      }

      if (knot.kind === "shy" && speed > SHY_SPEED && distance < 220 && knot.soothed <= 0) {
        knot.vx -= (dx / distance) * 75 * safeDt;
        knot.vy -= (dy / distance) * 75 * safeDt;
      }

      const passiveStillness = this.config.id >= 3 && state.stillness > 2.1 && distance < state.aura * 0.85;
      if ((input.inhaling && distance < state.aura) || passiveStillness) {
        const pull = (input.inhaling ? 190 : 55) * (1 - distance / Math.max(state.aura, distance + 1));
        knot.vx += (dx / distance) * pull * safeDt;
        knot.vy += (dy / distance) * pull * safeDt;
      }

      const damping = Math.pow(0.986, safeDt * 60);
      knot.vx *= damping;
      knot.vy *= damping;
      knot.x += knot.vx * safeDt;
      knot.y += knot.vy * safeDt;

      if (knot.x < WORLD.marginX || knot.x > WORLD.width - WORLD.marginX) {
        knot.vx *= -0.8;
        knot.x = Math.max(WORLD.marginX, Math.min(WORLD.width - WORLD.marginX, knot.x));
      }
      if (knot.y < WORLD.marginY || knot.y > WORLD.height - WORLD.marginY) {
        knot.vy *= -0.8;
        knot.y = Math.max(WORLD.marginY, Math.min(WORLD.height - WORLD.marginY, knot.y));
      }

      if ((input.inhaling || passiveStillness) && distance < 40 && knot.age > 0.8) {
        knot.alive = false;
        state.carried += 1;
        this.events.push({ type: "capture", x: knot.x, y: knot.y });

        if (this.config.id >= 5) {
          // Any light calls one neighbour; an echo thread calls everything around it.
          const reach = knot.kind === "echo" ? 280 : 150;
          const answering = state.knots.filter(
            (candidate) =>
              candidate.alive &&
              Math.hypot(candidate.x - knot.x, candidate.y - knot.y) < reach,
          );
          for (const echo of knot.kind === "echo" ? answering : answering.slice(0, 1)) {
            echo.soothed = 4;
            echo.vx += (player.x - echo.x) * 0.25;
            echo.vy += (player.y - echo.y) * 0.25;
            this.events.push({ type: "echo", x: knot.x, y: knot.y, toX: echo.x, toY: echo.y });
          }
        }
      }
    }

    if (this.lastInhaling && !input.inhaling) {
      if (state.breathTime >= DEEP_BREATH_SECONDS) this.breatheOutDeeply();
      if (state.carried > 0) this.plant();
    }

    if (state.free) {
      state.knots = state.knots.filter((knot) => knot.alive);
      this.spawnTimer += safeDt;
      if (state.knots.length < FREE_KNOTS && this.spawnTimer > 2.4) {
        this.spawnTimer = 0;
        const kinds = this.freeKinds();
        const kind = kinds[Math.floor(this.random() * kinds.length)];
        state.knots.push(...this.createKnots({ count: 1, kinds: [kind] }, player));
      }
    }

    this.lastInhaling = input.inhaling;
  }

  /** The reward of a slow breath: everything near grows calm and leans closer. */
  private breatheOutDeeply() {
    const { player, knots } = this.state;
    this.events.push({ type: "deepBreath", x: player.x, y: player.y });
    for (const knot of knots) {
      const distance = Math.hypot(knot.x - player.x, knot.y - player.y);
      if (!knot.alive || distance > 300) continue;
      knot.soothed = Math.max(knot.soothed, 3);
      knot.vx += ((player.x - knot.x) / Math.max(distance, 1)) * 34;
      knot.vy += ((player.y - knot.y) / Math.max(distance, 1)) * 34;
    }
  }

  private plant() {
    const { state } = this;
    const { player } = state;
    const count = state.carried;
    state.carried = 0;
    this.events.push({ type: "release", x: player.x, y: player.y, count });

    if (state.free) {
      for (let index = 0; index < count; index += 1) {
        state.blossoms.push({ id: (this.nextId += 1), ...this.findSoil(player), open: true });
      }
      state.blossoms = state.blossoms.slice(-FREE_FLOWER_LIMIT);
      return;
    }

    let remaining = count;
    for (const blossom of state.blossoms) {
      if (remaining === 0) break;
      if (blossom.open) continue;
      blossom.open = true;
      remaining -= 1;
    }

    if (state.blossoms.every((blossom) => blossom.open)) {
      state.mode = "levelComplete";
      this.events.push({ type: "levelComplete" });
    } else if (!state.knots.some((knot) => knot.alive)) {
      state.phase += 1;
      state.knots = this.createKnots(this.config.phases[state.phase], player);
      this.events.push({ type: "phase", count: state.phase });
    }
  }

  /** The roomiest of a few random spots around the player. */
  private findSoil(player: Point): Point {
    let best: Point = player;
    let bestRoom = -1;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      const angle = this.random() * Math.PI * 2;
      const radius = 50 + this.random() * 110;
      const spot = {
        x: Math.max(70, Math.min(WORLD.width - 70, player.x + Math.cos(angle) * radius)),
        y: Math.max(110, Math.min(WORLD.height - 110, player.y + Math.sin(angle) * radius)),
      };
      const room = Math.min(...this.state.blossoms.map(({ x, y }) => Math.hypot(x - spot.x, y - spot.y)), 999);
      if (room > bestRoom) {
        best = spot;
        bestRoom = room;
      }
    }
    return { x: Math.round(best.x), y: Math.round(best.y) };
  }

  drainEvents() {
    const result = this.events;
    this.events = [];
    return result;
  }

  visibleState() {
    const state = this.state;
    return {
      coordinateSystem: "1280x720; origin top-left; x increases right, y increases down",
      mode: state.mode,
      level: {
        number: state.levelIndex + 1,
        name: this.config.name,
        goal: state.free ? null : this.config.goal,
        phase: state.free ? null : state.phase + 1,
        free: state.free,
      },
      player: {
        x: Math.round(state.player.x),
        y: Math.round(state.player.y),
        vx: Math.round(state.player.vx),
        vy: Math.round(state.player.vy),
        auraRadius: Math.round(state.aura),
        inhaling: state.inhaling,
        carriedLights: state.carried,
        stillnessSeconds: Number(state.stillness.toFixed(1)),
      },
      knots: state.knots
        .filter((knot) => knot.alive)
        .map((knot) => ({
          id: knot.id,
          kind: knot.kind,
          x: Math.round(knot.x),
          y: Math.round(knot.y),
          soothed: knot.soothed > 0,
        })),
      blossoms: {
        open: state.blossoms.filter((blossom) => blossom.open).length,
        total: state.blossoms.length,
      },
      ability:
        this.config.id >= 3
          ? { name: "calm-pulse", key: "E", cooldown: Number(state.pulseCooldown.toFixed(1)) }
          : null,
      controls: {
        move: STRINGS[this.lang].controlsMove,
        inhale: STRINGS[this.lang].controlsInhale,
        exhale: STRINGS[this.lang].controlsExhale,
        pulse: this.config.id >= 3 ? "E" : "locked",
        pause: STRINGS[this.lang].controlsPause,
        fullscreen: STRINGS[this.lang].controlsFullscreen,
      },
    };
  }
}
