import Phaser from "phaser";
import { inputBridge } from "./input";
import { CalmModel, SHY_SPEED, type ActionFrame, type Blossom, type CalmEvent, type KnotState } from "./CalmModel";
import { mulberry32 } from "../random";
import type { LevelPalette } from "../content/levels";
import {
  FLOWER_SIZE,
  LAYER_WIDTH,
  LIGHT_SIZE,
  VIEW,
  getScenery,
  paintEdges,
  paintFlower,
  paintLight,
  paintMiddle,
  paintNear,
  paintSky,
  type MoteStyle,
} from "./scenery";

interface SceneCallbacks {
  onProgress: (open: number, total: number, carried: number) => void;
  onEvent: (event: CalmEvent) => void;
  onBreathing: (inhaling: boolean) => void;
  onPulseCooldown: (cooldown: number) => void;
  /** Darkness over the garden, so that the page around it can follow. */
  onDusk: (alpha: number) => void;
}

interface KnotView {
  graphics: Phaser.GameObjects.Graphics;
  glow: Phaser.GameObjects.Image;
  trail: { x: number; y: number }[];
  fear: number;
}

interface FlowerView {
  x: number;
  y: number;
  outer: Phaser.GameObjects.Image;
  inner: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  bud: Phaser.GameObjects.Image;
  size: number;
  phase: number;
  open: boolean;
  /** Seconds since opening; negative while the light is still on its way. */
  age: number;
}

interface Mote {
  image: Phaser.GameObjects.Image;
  x: number;
  y: number;
  speed: number;
  phase: number;
  size: number;
  alpha: number;
}

interface LightView {
  image: Phaser.GameObjects.Image;
  x: number;
  alpha: number;
  phase: number;
}

const TAU = Math.PI * 2;
const CENTER = { x: VIEW.width / 2, y: VIEW.height / 2 };
const BLOOM_SECONDS = 1.9;
const SEED_FLIGHT_SECONDS = 0.8;
const INFLOW_COUNT = 26;
/** The breathing guide of the free mode, in seconds. */
const GUIDE = { inhale: 4, exhale: 6 };
/** Flowers after which a free garden is fully awake. */
const FREE_AWAKE = 20;

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
const easeOut = (value: number) => 1 - (1 - clamp01(value)) ** 3;
/** A flower opens slightly too far and settles back. */
const unfold = (value: number) => {
  const t = clamp01(value) - 1;
  return 1 + 2.1 * t ** 3 + 1.1 * t ** 2;
};
const toTint = (hex: string) => Phaser.Display.Color.HexStringToColor(hex).color;

export class CalmScene extends Phaser.Scene {
  private model: CalmModel;
  private callbacks: SceneCallbacks;
  private renderScale: number;
  private levelObjects: Phaser.GameObjects.GameObject[] = [];
  private levelTextures: string[] = [];
  private textureSerial = 0;
  private middle?: Phaser.GameObjects.Image;
  private near?: Phaser.GameObjects.Image;
  private edges?: Phaser.GameObjects.Image;
  private awakenGlow?: Phaser.GameObjects.Image;
  private lightViews: LightView[] = [];
  private motes: Mote[] = [];
  private flowers = new Map<number, FlowerView>();
  private flowerKeys: { outer: string; inner: string }[] = [];
  private flowerRandom = mulberry32(1);
  private dusk?: Phaser.GameObjects.Rectangle;
  private knotViews = new Map<number, KnotView>();
  private carriedViews: Phaser.GameObjects.Image[] = [];
  private inflow: Phaser.GameObjects.Image[] = [];
  private trailGraphics?: Phaser.GameObjects.Graphics;
  private playerGlow?: Phaser.GameObjects.Image;
  private playerHalo?: Phaser.GameObjects.Image;
  private playerCore?: Phaser.GameObjects.Image;
  private auraRing?: Phaser.GameObjects.Image;
  private auraGraphics?: Phaser.GameObjects.Graphics;
  private currentPalette!: LevelPalette;
  private keys?: Record<string, Phaser.Input.Keyboard.Key>;
  private pointerTarget: { x: number; y: number } | null = null;
  private pointerSeen = false;
  private pulseWasDown = false;
  private lastBreathing = false;
  private lastOpen = -1;
  private lastCarried = -1;
  private lastDusk = -1;
  private deterministic = false;
  /** Keeps running after a garden is complete, unlike the model's own clock. */
  private clock = 0;
  private trailTimer = 0;
  private breath = 0;
  private awaken = 0;
  private parallax = 0;
  /** 0 = asleep, 1 = every flower open. Follows the real progress slowly. */
  private wakefulness = 0;

  constructor(model: CalmModel, callbacks: SceneCallbacks, renderScale: number) {
    super({ key: "calm" });
    this.model = model;
    this.callbacks = callbacks;
    this.renderScale = renderScale;
  }

  create() {
    this.createBaseTextures();
    // No key capture: Phaser would swallow Space and the arrows on the menus too.
    // main.ts blocks their browser defaults while a garden is being played.
    this.keys = this.input.keyboard?.addKeys("W,A,S,D,E,SPACE,UP,DOWN,LEFT,RIGHT", false) as
      | Record<string, Phaser.Input.Keyboard.Key>
      | undefined;

    const follow = (pointer: Phaser.Input.Pointer) => {
      this.pointerTarget = { x: pointer.worldX, y: pointer.worldY };
      this.pointerSeen = true;
    };
    this.input.on("pointermove", follow);
    this.input.on("pointerdown", follow);
    this.events.on("shutdown", () => {
      this.input.removeAllListeners();
    });

    this.buildLevel();
    this.scale.on("resize", () => this.refreshCamera());
    this.refreshCamera();
  }

  /** The world is always 1280x720; the canvas may hold more pixels for sharp screens. */
  private refreshCamera() {
    this.cameras.main
      .setViewport(0, 0, this.scale.width, this.scale.height)
      .setZoom(this.renderScale)
      .centerOn(CENTER.x, CENTER.y);
    this.refreshEdges();
  }

  startLevel(index: number, free = false, garden: { x: number; y: number }[] = []) {
    this.model.loadLevel(index, free, garden);
    if (!this.sys.isActive()) return;
    this.buildLevel();
    if (!inputBridge.reducedMotion) {
      const ground = Phaser.Display.Color.HexStringToColor(getScenery(this.model.config.id).ground);
      this.cameras.main.fadeIn(900, ground.red, ground.green, ground.blue);
    }
  }

  clearMotionEffects() {
    if (!this.sys.isActive()) return;
    this.tweens.killAll();
    this.cameras.main.resetFX();
    for (const child of this.children.list.slice()) {
      if (child.getData("motionEffect")) child.destroy();
    }
  }

  // -------------------------------------------------------------- building

  private paintTexture(
    name: string,
    width: number,
    height: number,
    paint: (context: CanvasRenderingContext2D) => void,
    scale = this.renderScale,
  ) {
    const key = `${name}-${(this.textureSerial += 1)}`;
    const texture = this.textures.createCanvas(key, Math.round(width * scale), Math.round(height * scale))!;
    texture.context.scale(scale, scale);
    paint(texture.context);
    texture.refresh();
    this.levelTextures.push(key);
    return key;
  }

  private place<T extends Phaser.GameObjects.GameObject>(object: T): T {
    this.levelObjects.push(object);
    return object;
  }

  private addImage(x: number, y: number, key: string, depth: number) {
    return this.place(this.add.image(x, y, key).setDepth(depth));
  }

  private addLight(x: number, y: number, key: string, depth: number, color: string) {
    return this.addImage(x, y, key, depth).setBlendMode(Phaser.BlendModes.ADD).setTint(toTint(color));
  }

  private buildLevel() {
    this.clearMotionEffects();
    this.levelObjects.forEach((object) => object.destroy());
    this.levelTextures.forEach((key) => this.textures.remove(key));
    this.levelObjects = [];
    this.levelTextures = [];
    this.lightViews = [];
    this.motes = [];
    this.flowers.clear();
    this.carriedViews = [];
    this.inflow = [];
    this.knotViews.clear();

    const { config } = this.model;
    const palette = config.palette;
    this.currentPalette = palette;
    this.lastOpen = -1;
    this.lastCarried = -1;
    this.pointerTarget = null;
    this.pointerSeen = false;
    this.breath = 0;
    this.awaken = 0;
    this.parallax = 0;
    this.wakefulness = this.progress();

    const { width, height } = VIEW;
    const layer = (name: string, layerWidth: number, depth: number, paint: (context: CanvasRenderingContext2D) => void) =>
      this.addImage(CENTER.x, CENTER.y, this.paintTexture(name, layerWidth, height, paint), depth).setScale(
        1 / this.renderScale,
      );
    layer("sky", width, -30, (context) => paintSky(context, config));
    this.buildLights();
    this.middle = layer("middle", LAYER_WIDTH, -20, (context) => paintMiddle(context, config));
    this.near = layer("near", LAYER_WIDTH, -12, (context) => paintNear(context, config));
    this.awakenGlow = this.addLight(CENTER.x, 430, "soft-glow", -11, palette.glow).setScale(7, 4.4).setAlpha(0);
    this.edges = layer("edges", width, -10, (context) => paintEdges(context, config));
    // A sleeping garden lies in dusk; every flower lifts some of it.
    this.dusk = this.place(
      this.add.rectangle(CENTER.x, CENTER.y, width, height, toTint(getScenery(config.id).ground)).setDepth(-9),
    );
    this.buildMotes(getScenery(config.id).motes);
    this.prepareFlowers();

    this.trailGraphics = this.place(this.add.graphics().setDepth(1).setBlendMode(Phaser.BlendModes.ADD));
    this.auraRing = this.addLight(CENTER.x, CENTER.y, "aura-ring", 1, palette.glow);
    this.auraGraphics = this.place(this.add.graphics().setDepth(1));
    this.playerGlow = this.addLight(CENTER.x, CENTER.y, "soft-glow", 4, palette.glow);
    this.playerHalo = this.addLight(CENTER.x, CENTER.y, "halo", 4, palette.accent);
    this.playerCore = this.addLight(CENTER.x, CENTER.y, "core", 5, palette.accent);
    this.inflow = Array.from({ length: INFLOW_COUNT }, (_, index) =>
      this.addLight(0, 0, "spark", 4, index % 3 ? palette.glow : palette.warm).setVisible(false),
    );
    this.carriedViews = Array.from({ length: 12 }, () =>
      this.addLight(CENTER.x, CENTER.y, "spark", 6, palette.warm).setVisible(false),
    );

    this.refreshEdges();
    this.syncViews(0);
  }

  /** The soft side edges are only needed when the page shows beside the canvas. */
  private refreshEdges() {
    this.edges?.setVisible(this.scale.parentSize.width > this.scale.displaySize.width + 2);
  }

  private buildLights() {
    const { config } = this.model;
    const kind = getScenery(config.id).light;
    const { palette } = config;
    const size = LIGHT_SIZE[kind];
    const add = (x: number, y: number, seed: number, color: string, alpha: number, scaleX = 1, scaleY = 1) => {
      const key = this.paintTexture(kind, size.width, size.height, (context) => paintLight(context, kind, seed), 1);
      const image = this.addLight(x, y, key, -25, color).setAlpha(alpha).setScale(scaleX, scaleY);
      this.lightViews.push({ image, x, alpha, phase: seed * 1.7 });
      return image;
    };

    if (kind === "aurora") {
      add(380, 200, 1, palette.warm, 0.62, 1.1, 1);
      add(880, 170, 2, palette.glow, 0.6, 1.15, 1.05);
      add(640, 120, 3, palette.warm, 0.34, 1.4, 0.8);
    } else if (kind === "rays") {
      add(640, 520, 4, palette.glow, 0.34, 1.7, 1.7);
      add(640, 520, 9, palette.accent, 0.2, 1.3, 1.3);
    } else if (kind === "shafts") {
      [170, 400, 610, 830, 1090].forEach((x, index) =>
        add(x, 330, index + 1, palette.accent, 0.3 + (index % 2) * 0.12, 0.9 + (index % 3) * 0.4).setRotation(
          0.2 - index * 0.055,
        ),
      );
    } else {
      [180, 560, 1010].forEach((x, index) => add(x, 500 + (index % 2) * 60, index + 1, palette.mist, 0.5, 1.2, 0.8));
    }
  }

  private buildMotes(style: MoteStyle) {
    const random = mulberry32(this.model.config.seed + 11);
    const { palette } = this.model.config;
    const count = { rise: 46, bubble: 40, spore: 60, snow: 84, twinkle: 58, ember: 62 }[style];
    for (let index = 0; index < count; index += 1) {
      const color = style === "snow" ? "#f1ecff" : index % 4 ? palette.accent : palette.warm;
      const size = style === "bubble" ? 0.25 + random() * 0.75 : 0.22 + random() ** 2 * 0.8;
      this.motes.push({
        image: this.addLight(0, 0, style === "bubble" ? "bubble" : "spark", -4, color).setScale(size),
        x: random() * VIEW.width,
        y: random() * VIEW.height,
        speed: 0.5 + random(),
        phase: random() * TAU,
        size,
        alpha: 0.25 + random() * 0.5,
      });
    }
  }

  private prepareFlowers() {
    const { config } = this.model;
    this.flowerRandom = mulberry32(config.seed + 3);
    // Two tints of the same species, so that a full garden does not look stamped.
    this.flowerKeys = [0, 1].map((variant) => {
      const paint = (part: "outer" | "inner") =>
        this.paintTexture(
          `flower-${part}`, FLOWER_SIZE, FLOWER_SIZE,
          (context) => paintFlower(context, config, part, variant), 1,
        );
      return { outer: paint("outer"), inner: paint("inner") };
    });
  }

  private createFlower({ id, x, y, open }: Blossom, index: number): FlowerView {
    const { palette } = this.model.config;
    const keys = this.flowerKeys[index % 3 === 2 ? 1 : 0];
    const view: FlowerView = {
      x,
      y,
      glow: this.addLight(x, y, "soft-glow", -3, palette.glow).setAlpha(0),
      outer: this.addImage(x, y, keys.outer, -2).setVisible(false),
      inner: this.addImage(x, y, keys.inner, -1).setVisible(false),
      bud: this.addLight(x, y, "bud", -1, palette.accent),
      size: 0.27 + this.flowerRandom() * 0.13,
      phase: id * 1.3,
      // Flowers of a saved garden are already open when it is entered.
      open: open && this.model.state.elapsed === 0,
      age: BLOOM_SECONDS,
    };
    this.flowers.set(id, view);
    return view;
  }

  private createKnot(knot: KnotState): KnotView {
    const view: KnotView = {
      graphics: this.place(this.add.graphics().setDepth(3)),
      glow: this.addLight(knot.x, knot.y, "soft-glow", 2, this.currentPalette.accent),
      trail: [],
      fear: 0,
    };
    this.knotViews.set(knot.id, view);
    return view;
  }

  private discard(...objects: Phaser.GameObjects.GameObject[]) {
    objects.forEach((object) => object.destroy());
    this.levelObjects = this.levelObjects.filter((object) => !objects.includes(object));
  }

  private progress() {
    const { blossoms, free } = this.model.state;
    const open = blossoms.filter((blossom) => blossom.open).length;
    return Math.min(1, open / (free ? FREE_AWAKE : blossoms.length));
  }

  // -------------------------------------------------------------- stepping

  update(_time: number, deltaMs: number) {
    if (this.deterministic) return;
    this.step(Math.min(deltaMs, 34) / 1000);
  }

  advanceDeterministic(ms: number) {
    this.deterministic = true;
    const steps = Math.max(1, Math.round(ms / (1000 / 60)));
    for (let index = 0; index < steps; index += 1) this.step(1 / 60);
    this.deterministic = false;
  }

  private step(dt: number) {
    const state = this.model.state;
    if (state.mode === "playing") {
      const left = Boolean(this.keys?.LEFT.isDown || this.keys?.A.isDown);
      const right = Boolean(this.keys?.RIGHT.isDown || this.keys?.D.isDown);
      const up = Boolean(this.keys?.UP.isDown || this.keys?.W.isDown);
      const down = Boolean(this.keys?.DOWN.isDown || this.keys?.S.isDown);
      const pulseDown = Boolean(this.keys?.E.isDown || inputBridge.pulseRequested);
      const action: ActionFrame = {
        moveX: Number(right) - Number(left),
        moveY: Number(down) - Number(up),
        pointerTarget: this.pointerSeen ? this.pointerTarget : null,
        inhaling: Boolean(this.isCanvasPressed() || this.keys?.SPACE.isDown || inputBridge.domBreathing),
        pulse: pulseDown && !this.pulseWasDown,
      };
      this.pulseWasDown = pulseDown;
      inputBridge.pulseRequested = false;
      this.model.update(dt, action);
    }

    if (state.inhaling !== this.lastBreathing) {
      this.lastBreathing = state.inhaling;
      this.callbacks.onBreathing(state.inhaling);
    }

    for (const event of this.model.drainEvents()) {
      this.playEvent(event);
      this.callbacks.onEvent(event);
    }

    this.syncViews(state.mode === "paused" ? 0 : dt);
    this.callbacks.onPulseCooldown(state.pulseCooldown);
  }

  /** Phaser also tracks presses on the DOM buttons; only the garden itself should breathe. */
  private isCanvasPressed() {
    return this.input.manager.pointers.some(
      (pointer) => pointer.isDown && pointer.primaryDown && pointer.downElement === this.game.canvas,
    );
  }

  // -------------------------------------------------------------- drawing

  private syncViews(dt: number) {
    const state = this.model.state;
    const reduced = inputBridge.reducedMotion;
    this.clock += dt;
    const time = reduced ? 0 : this.clock;

    const inhaling = state.inhaling && state.mode === "playing";
    this.breath += (Number(inhaling) - this.breath) * (reduced ? 1 : 1 - Math.exp(-dt * 3.2));
    const finished = state.mode === "levelComplete" || state.mode === "journeyComplete";
    this.awaken = finished ? Math.min(1, this.awaken + (reduced ? 1 : dt / 2.4)) : 0;

    this.syncScenery(time, dt);
    this.syncFlowers(time, dt);
    this.syncKnots(time, dt);
    this.syncPlayer(time);

    const open = state.blossoms.filter((blossom) => blossom.open).length;
    if (open !== this.lastOpen || state.carried !== this.lastCarried) {
      this.lastOpen = open;
      this.lastCarried = state.carried;
      this.callbacks.onProgress(open, state.blossoms.length, state.carried);
    }
  }

  private syncScenery(time: number, dt: number) {
    const reduced = inputBridge.reducedMotion;
    const { id } = this.model.config;
    const { light, motes } = getScenery(id);

    const target = reduced ? 0 : (this.model.state.player.x - CENTER.x) / 540;
    this.parallax = reduced ? 0 : this.parallax + (target - this.parallax) * (1 - Math.exp(-dt * 1.6));
    this.middle?.setX(CENTER.x - this.parallax * 14);
    this.near?.setX(CENTER.x - this.parallax * 38);

    this.wakefulness += (this.progress() - this.wakefulness) * (reduced ? 1 : 1 - Math.exp(-dt * 0.9));
    const progress = this.wakefulness;
    this.awakenGlow?.setAlpha(progress * 0.1 + this.breath * 0.035 + easeOut(this.awaken) * 0.2);
    const dusk = Math.round((1 - progress) * 0.42 * (1 - this.breath * 0.18) * 500) / 500;
    if (dusk !== this.lastDusk) this.callbacks.onDusk(dusk);
    this.lastDusk = dusk;
    this.dusk?.setAlpha(dusk);

    this.lightViews.forEach((view, index) => {
      const slow = Math.sin(time * 0.11 + view.phase);
      if (light === "rays") {
        view.image.setRotation(time * (index % 2 ? -0.012 : 0.016));
      } else {
        view.image.setX(view.x + slow * (light === "shafts" ? 22 : 60));
        if (light === "aurora") view.image.setRotation(Math.sin(time * 0.07 + view.phase * 2) * 0.05);
      }
      const shimmer = 0.86 + Math.sin(time * 0.23 + view.phase * 1.4) * 0.14;
      view.image.setAlpha(Math.min(1, view.alpha * shimmer * (0.72 + progress * 0.5 + this.breath * 0.12 + this.awaken * 0.35)));
    });

    for (const mote of this.motes) {
      let { x, y } = mote;
      let alpha = mote.alpha;
      const sway = Math.sin(time * 0.5 * mote.speed + mote.phase);
      const breathe = 0.72 + Math.sin(time * 0.6 * mote.speed + mote.phase * 3) * 0.28;
      if (motes === "twinkle") {
        x += sway * 9;
        y += Math.cos(time * 0.3 + mote.phase) * 7;
        alpha *= breathe;
      } else {
        const velocity = { rise: -9, bubble: -24, spore: -5, snow: 17, ember: -19 }[motes];
        x += sway * (motes === "snow" ? 26 : 14);
        y = Phaser.Math.Wrap(y + time * velocity * mote.speed, -20, VIEW.height + 20);
        // Fade near the top and bottom, so that wrapping around is never visible.
        alpha *= breathe * clamp01(Math.min(y, VIEW.height - y) / 90);
      }
      mote.image.setPosition(x, y).setAlpha(alpha * (1 + this.awaken * 0.5));
    }
  }

  private syncFlowers(time: number, dt: number) {
    const reduced = inputBridge.reducedMotion;
    const { blossoms } = this.model.state;
    let launched = 0;

    if (this.flowers.size > blossoms.length) {
      const alive = new Set(blossoms.map((blossom) => blossom.id));
      for (const [id, view] of this.flowers) {
        if (alive.has(id)) continue;
        this.discard(view.glow, view.outer, view.inner, view.bud);
        this.flowers.delete(id);
      }
    }

    blossoms.forEach((blossom, index) => {
      const flower = this.flowers.get(blossom.id) ?? this.createFlower(blossom, blossom.id);
      const shouldOpen = blossom.open;
      if (shouldOpen !== flower.open) {
        flower.open = shouldOpen;
        const delay = launched * 0.13;
        flower.age = -(SEED_FLIGHT_SECONDS + delay);
        if (shouldOpen && !reduced) this.sendSeed(flower, delay);
        launched += 1;
      }
      if (flower.open) flower.age = reduced ? BLOOM_SECONDS : flower.age + dt;

      const bloom = flower.open ? clamp01(flower.age / BLOOM_SECONDS) : 0;
      const visible = bloom > 0;
      const sway = Math.sin(time * 0.5 + flower.phase);
      const cheer = 1 + easeOut(this.awaken) * 0.2;
      const bob = flower.y + Math.sin(time * 0.42 + flower.phase) * 3;

      flower.bud
        .setVisible(bloom < 0.35 && !this.model.state.free)
        .setAlpha((0.5 + Math.sin(time * 0.8 + index * 0.7) * 0.12) * (1 - bloom / 0.35));
      flower.glow
        .setPosition(flower.x, bob)
        .setScale(0.55 + bloom * 0.75 * cheer)
        .setAlpha(visible ? 0.3 * easeOut(bloom) * cheer + Math.sin(bloom * Math.PI) * 0.18 : 0.1);
      flower.outer
        .setVisible(visible)
        .setPosition(flower.x, bob)
        .setScale(Math.max(0.001, unfold(bloom * 1.25) * flower.size * cheer))
        .setRotation(flower.phase + sway * 0.05 - (1 - easeOut(bloom)) * 0.9)
        .setAlpha(clamp01(bloom * 4));
      const innerBloom = clamp01((bloom - 0.28) / 0.72);
      flower.inner
        .setVisible(innerBloom > 0)
        .setPosition(flower.x, bob)
        .setScale(Math.max(0.001, unfold(innerBloom) * flower.size * cheer))
        .setRotation(flower.phase + sway * 0.08 + (1 - easeOut(innerBloom)) * 1.2)
        .setAlpha(clamp01(innerBloom * 4));
    });
  }

  /** The released light flies in an arc to the place where its flower opens. */
  private sendSeed(flower: FlowerView, delay: number) {
    const { x, y } = this.model.state.player;
    const bend = { x: (x + flower.x) / 2 + (flower.y - y) * 0.28, y: (y + flower.y) / 2 - (flower.x - x) * 0.28 };
    const seed = this.add
      .image(x, y, "core")
      .setData("motionEffect", true)
      .setTint(toTint(this.currentPalette.warm))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(0.62)
      .setDepth(7);
    const tail = this.add.graphics().setData("motionEffect", true).setBlendMode(Phaser.BlendModes.ADD).setDepth(6);
    const color = toTint(this.currentPalette.warm);
    const at = (t: number) => ({
      x: (1 - t) ** 2 * x + 2 * (1 - t) * t * bend.x + t * t * flower.x,
      y: (1 - t) ** 2 * y + 2 * (1 - t) * t * bend.y + t * t * flower.y,
    });
    const flight = { t: 0 };
    this.tweens.add({
      targets: flight,
      t: 1,
      delay: delay * 1000,
      duration: SEED_FLIGHT_SECONDS * 1000,
      ease: "Sine.easeInOut",
      onUpdate: () => {
        const head = at(flight.t);
        seed.setPosition(head.x, head.y);
        tail.clear();
        let from = head;
        for (let part = 1; part <= 12; part += 1) {
          const to = at(Math.max(0, flight.t - part * 0.024));
          tail.lineStyle(2.6 * (1 - part / 13), color, 0.6 * (1 - part / 13));
          tail.lineBetween(from.x, from.y, to.x, to.y);
          from = to;
        }
      },
      onComplete: () => {
        seed.destroy();
        tail.destroy();
      },
    });
  }

  private syncKnots(time: number, dt: number) {
    const { state, config } = this.model;
    const reduced = inputBridge.reducedMotion;
    const accent = toTint(this.currentPalette.accent);
    const glow = toTint(this.currentPalette.glow);
    const warm = toTint(this.currentPalette.warm);
    const trails = this.trailGraphics;
    trails?.clear();

    this.trailTimer += dt;
    const sample = this.trailTimer > 0.07;
    if (sample) this.trailTimer = 0;
    const playerSpeed = Math.hypot(state.player.vx, state.player.vy);

    // Echo threads hear each other: a faint line shows who will answer.
    if (config.id >= 5 && trails) {
      const echoes = state.knots.filter((knot) => knot.alive && knot.kind === "echo");
      for (const echo of echoes) {
        for (const other of state.knots) {
          if (!other.alive || other === echo) continue;
          const distance = Math.hypot(other.x - echo.x, other.y - echo.y);
          if (distance > 280) continue;
          trails.lineStyle(1, warm, 0.2 * (1 - distance / 280) + 0.04);
          trails.lineBetween(echo.x, echo.y, other.x, other.y);
        }
      }
    }

    const present = new Set(state.knots.map((knot) => knot.id));
    for (const [id, view] of this.knotViews) {
      if (present.has(id)) continue;
      this.discard(view.graphics, view.glow);
      this.knotViews.delete(id);
    }

    for (const knot of state.knots) {
      const view = this.knotViews.get(knot.id) ?? this.createKnot(knot);
      const arrival = reduced ? 1 : easeOut(knot.age / 1.6);
      view.graphics.setVisible(knot.alive);
      view.glow.setVisible(knot.alive);
      if (!knot.alive) continue;

      const soothed = knot.soothed > 0;
      const distance = Math.hypot(state.player.x - knot.x, state.player.y - knot.y);
      const afraid = knot.kind === "shy" && !soothed && playerSpeed > SHY_SPEED && distance < 220;
      view.fear += (Number(afraid) - view.fear) * (reduced ? 1 : 1 - Math.exp(-dt * 5));

      if (sample && !reduced) {
        view.trail.unshift({ x: knot.x, y: knot.y });
        if (view.trail.length > 22) view.trail.pop();
      }
      if (reduced) view.trail.length = 0;
      if (trails) {
        let from = { x: knot.x, y: knot.y };
        view.trail.forEach((point, index) => {
          const fade = 1 - index / 22;
          trails.lineStyle(2.4 * fade, soothed ? warm : glow, 0.42 * fade);
          trails.lineBetween(from.x, from.y, point.x, point.y);
          from = point;
        });
      }

      const closeness = clamp01(1 - distance / Math.max(1, state.aura)) * this.breath;
      view.glow
        .setPosition(knot.x, knot.y)
        .setTint(soothed ? warm : accent)
        .setScale((0.36 + closeness * 0.22) * (1 - view.fear * 0.4))
        .setAlpha(((soothed ? 0.55 : 0.38) + closeness * 0.35 - view.fear * 0.2) * arrival);
      view.graphics.setPosition(knot.x, knot.y).setAlpha(arrival).setScale(0.4 + arrival * 0.6);
      this.drawKnot(view.graphics, knot, time, view.fear, soothed ? warm : accent);
    }
  }

  /** Every kind of thread has its own silhouette, so its behaviour can be recognised. */
  private drawKnot(graphics: Phaser.GameObjects.Graphics, knot: KnotState, time: number, fear: number, color: number) {
    const phase = knot.phase + time * 0.4;
    graphics.clear();

    if (knot.kind === "orbit") {
      // A small planet with two tilted rings.
      for (let ring = 0; ring < 2; ring += 1) {
        const tilt = knot.phase + ring * 1.25 + time * 0.12;
        const at = (angle: number) => {
          const x = Math.cos(angle) * (21 + ring * 5);
          const y = Math.sin(angle) * (7 + ring * 2);
          return { x: x * Math.cos(tilt) - y * Math.sin(tilt), y: x * Math.sin(tilt) + y * Math.cos(tilt) };
        };
        graphics.lineStyle(1.3, color, 0.62);
        graphics.strokePoints(Array.from({ length: 33 }, (_, index) => at((index / 32) * TAU)) as Phaser.Math.Vector2[]);
        const moon = at(phase * (ring ? -1.6 : 2.1));
        graphics.fillStyle(color, 1).fillCircle(moon.x, moon.y, 2.7);
      }
      graphics.fillStyle(color, 0.32).fillCircle(0, 0, 8);
      graphics.fillStyle(color, 0.95).fillCircle(0, 0, 4.2);
      return;
    }

    if (knot.kind === "shy") {
      // An anemone that pulls its arms in when it is rushed.
      const reach = 23 * (1 - fear * 0.62);
      for (let arm = 0; arm < 9; arm += 1) {
        const angle = (arm / 9) * TAU + Math.sin(phase * 0.5) * 0.2;
        const curl = Math.sin(phase * 1.4 + arm * 1.1) * 0.35 + fear * 1.5;
        const points = Array.from({ length: 7 }, (_, index) => {
          const along = index / 6;
          const radius = 5 + reach * along;
          return { x: Math.cos(angle + curl * along) * radius, y: Math.sin(angle + curl * along) * radius };
        });
        graphics.lineStyle(1.5, color, 0.62);
        graphics.strokePoints(points as Phaser.Math.Vector2[]);
        graphics.fillStyle(color, 0.95).fillCircle(points[6].x, points[6].y, 1.9);
      }
      graphics.fillStyle(color, 0.45).fillCircle(0, 0, 5.5);
      return;
    }

    if (knot.kind === "echo") {
      // A bell point that keeps sending out rings.
      for (let ring = 0; ring < 3; ring += 1) {
        const grow = (time * 0.22 + ring / 3 + knot.phase) % 1;
        graphics.lineStyle(1.6, color, 0.75 * (1 - grow) * Math.min(1, grow * 5));
        graphics.strokeCircle(0, 0, 6 + grow * 28);
      }
      graphics.fillStyle(color, 0.95);
      const size = 7.5 + Math.sin(phase) * 0.8;
      graphics.fillPoints(
        [
          { x: 0, y: -size }, { x: size * 0.62, y: 0 }, { x: 0, y: size }, { x: -size * 0.62, y: 0 },
        ] as Phaser.Math.Vector2[],
        true,
      );
      return;
    }

    // Drift: a loose tangle of thread.
    for (let layer = 0; layer < 3; layer += 1) {
      graphics.lineStyle(1.5 - layer * 0.25, color, 0.78 - layer * 0.16);
      const points = Array.from({ length: 41 }, (_, index) => {
        const angle = (index / 40) * TAU;
        const radius =
          12 + layer * 3.4 +
          Math.sin(angle * 2 + phase * (1 + layer * 0.3)) * 5.5 +
          Math.sin(angle * 3 - phase * 0.7 + layer * 2) * 3.5;
        const spin = angle + layer * 1.1;
        return { x: Math.cos(spin) * radius, y: Math.sin(spin) * radius * 0.84 };
      });
      graphics.strokePoints(points as Phaser.Math.Vector2[]);
    }
    graphics.fillStyle(color, 0.9).fillCircle(0, 0, 2.8);
  }

  private syncPlayer(time: number) {
    const { state, config } = this.model;
    const { player } = state;
    const { breath } = this;
    const auraColor = toTint(this.currentPalette.glow);

    this.playerGlow
      ?.setPosition(player.x, player.y)
      .setScale(0.78 + breath * 0.42 + Math.sin(time * 1.1) * 0.03 + easeOut(this.awaken) * 0.7);
    this.playerCore?.setPosition(player.x, player.y).setScale(0.95 + breath * 0.25 + Math.sin(time * 1.2) * 0.04);
    this.playerHalo
      ?.setPosition(player.x, player.y)
      .setRotation(time * 0.14)
      .setScale(0.34 + breath * 0.2 + Math.sin(time * 0.8) * 0.01)
      .setAlpha(0.55 + breath * 0.35);
    // The texture's bright rim lies at 96 % of its half width.
    this.auraRing
      ?.setPosition(player.x, player.y)
      .setScale(state.aura / (256 * 0.96))
      .setAlpha(0.24 + breath * 0.32);

    this.auraGraphics?.clear();
    if (state.stillness > 2 && config.id >= 3) {
      this.auraGraphics?.lineStyle(1.5, auraColor, Math.min(0.4, (state.stillness - 2) * 0.16));
      this.auraGraphics?.strokeCircle(player.x, player.y, state.aura * 1.06);
    }

    if (state.free && this.auraGraphics) {
      // Breathing guide: grows for four seconds, shrinks for six.
      const moment = state.elapsed % (GUIDE.inhale + GUIDE.exhale);
      const growing = moment < GUIDE.inhale;
      const part = growing ? moment / GUIDE.inhale : 1 - (moment - GUIDE.inhale) / GUIDE.exhale;
      const size = 0.5 - Math.cos(part * Math.PI) / 2;
      this.auraGraphics.lineStyle(2, toTint(growing ? this.currentPalette.warm : this.currentPalette.accent), 0.55);
      this.auraGraphics.strokeCircle(player.x, player.y, 52 + size * 46);
    }

    // Light streams towards the player for as long as the breath goes in.
    const flowing = breath > 0.02 && !inputBridge.reducedMotion;
    this.inflow.forEach((spark, index) => {
      spark.setVisible(flowing);
      if (!flowing) return;
      const seed = (index * 0.618) % 1;
      const travel = (time * (0.34 + seed * 0.22) + seed * 7) % 1;
      const angle = index * 2.39996 + travel * 1.3;
      const radius = state.aura * (1 - travel ** 1.5);
      spark
        .setPosition(player.x + Math.cos(angle) * radius, player.y + Math.sin(angle) * radius)
        .setScale(0.3 + seed * 0.4)
        .setAlpha(breath * Math.sin(travel * Math.PI) * 0.85);
    });

    this.carriedViews.forEach((view, index) => {
      const visible = index < state.carried;
      view.setVisible(visible);
      if (!visible) return;
      const angle = time * (0.7 + index * 0.06) + (index / Math.max(1, state.carried)) * TAU;
      const radius = 34 + (index % 3) * 9;
      view.setPosition(player.x + Math.cos(angle) * radius, player.y + Math.sin(angle) * radius);
      view.setScale(1.15 + Math.sin(time * 2 + index) * 0.14);
    });
  }

  // -------------------------------------------------------------- effects

  private playEvent(event: CalmEvent) {
    if (inputBridge.reducedMotion) return;
    const x = event.x ?? this.model.state.player.x;
    const y = event.y ?? this.model.state.player.y;
    const palette = this.currentPalette;
    if (event.type === "capture") {
      this.burst(x, y, palette.warm, 12, 44);
      this.ringWave(x, y, palette.warm, 56);
    }
    if (event.type === "release") {
      this.ringWave(x, y, palette.glow);
      this.burst(x, y, palette.glow, Math.min(26, 10 + (event.count ?? 1) * 3), 115);
    }
    if (event.type === "pulse") {
      this.ringWave(x, y, palette.warm, 370);
      this.ringWave(x, y, palette.glow, 300, 160);
    }
    if (event.type === "echo") {
      this.ringWave(event.toX ?? x, event.toY ?? y, palette.warm, 60, 220);
    }
    if (event.type === "deepBreath") {
      this.ringWave(x, y, palette.accent, 300);
    }
    if (event.type === "phase") {
      this.model.state.knots.forEach((knot, index) => {
        this.ringWave(knot.x, knot.y, palette.warm, 70, 200 + index * 120);
      });
    }
    if (event.type === "levelComplete") {
      Array.from(this.flowers.values()).forEach((flower, index) => {
        this.ringWave(flower.x, flower.y, palette.accent, 90, 900 + index * 70);
      });
    }
  }

  private burst(x: number, y: number, colorHex: string, count: number, distance: number) {
    const color = toTint(colorHex);
    for (let index = 0; index < count; index += 1) {
      const spark = this.add
        .image(x, y, "spark")
        .setData("motionEffect", true)
        .setTint(color)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(8)
        .setScale(0.5 + Math.random() * 0.7);
      const angle = (index / count) * TAU + Math.random() * 0.35;
      const radius = distance * (0.45 + Math.random() * 0.55);
      this.tweens.add({
        targets: spark,
        x: x + Math.cos(angle) * radius,
        y: y + Math.sin(angle) * radius,
        alpha: 0,
        scale: 0.1,
        duration: 850 + Math.random() * 450,
        ease: "Cubic.easeOut",
        onComplete: () => spark.destroy(),
      });
    }
  }

  private ringWave(x: number, y: number, colorHex: string, maxRadius = 230, delay = 0) {
    const ring = this.add
      .image(x, y, "aura-ring")
      .setData("motionEffect", true)
      .setTint(toTint(colorHex))
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(7)
      .setScale(0.06)
      .setAlpha(0);
    this.tweens.add({
      targets: ring,
      scale: maxRadius / (256 * 0.96),
      alpha: { from: 0.75, to: 0 },
      delay,
      duration: 900 + maxRadius * 1.8,
      ease: "Sine.easeOut",
      onComplete: () => ring.destroy(),
    });
  }

  // -------------------------------------------------------------- shared textures

  private createBaseTextures() {
    const canvas = (key: string, size: number, paint: (context: CanvasRenderingContext2D, middle: number) => void) => {
      if (this.textures.exists(key)) return;
      const texture = this.textures.createCanvas(key, size, size)!;
      paint(texture.context, size / 2);
      texture.refresh();
    };
    const radial = (key: string, size: number, stops: [number, number][]) =>
      canvas(key, size, (context, middle) => {
        const gradient = context.createRadialGradient(middle, middle, 0, middle, middle, middle);
        for (const [offset, alpha] of stops) gradient.addColorStop(offset, `rgba(255,255,255,${alpha})`);
        context.fillStyle = gradient;
        context.fillRect(0, 0, size, size);
      });

    radial("soft-glow", 256, [[0, 0.95], [0.12, 0.54], [0.42, 0.12], [1, 0]]);
    radial("core", 48, [[0, 1], [0.25, 0.92], [0.55, 0.3], [1, 0]]);
    radial("spark", 18, [[0, 1], [0.2, 0.75], [1, 0]]);
    radial("bubble", 40, [[0, 0.05], [0.7, 0.12], [0.86, 0.75], [1, 0]]);
    radial("aura-ring", 512, [[0, 0], [0.6, 0.01], [0.9, 0.09], [0.95, 0.2], [0.96, 0.62], [0.968, 0.62], [0.98, 0.1], [1, 0]]);
    canvas("halo", 256, (context, middle) => {
      // A wreath of thin petals around the player.
      context.translate(middle, middle);
      for (let index = 0; index < 12; index += 1) {
        context.rotate(TAU / 12);
        const gradient = context.createLinearGradient(44, 0, 118, 0);
        gradient.addColorStop(0, "rgba(255,255,255,0)");
        gradient.addColorStop(0.5, "rgba(255,255,255,0.55)");
        gradient.addColorStop(1, "rgba(255,255,255,0.05)");
        context.fillStyle = gradient;
        context.beginPath();
        context.ellipse(80, 0, 38, 8, 0, 0, TAU);
        context.fill();
      }
    });
    canvas("bud", 48, (context, middle) => {
      context.translate(middle, middle);
      context.fillStyle = "rgba(255,255,255,0.5)";
      context.strokeStyle = "rgba(255,255,255,0.75)";
      for (let index = 0; index < 5; index += 1) {
        context.rotate(TAU / 5);
        context.beginPath();
        context.ellipse(5.5, 0, 6, 3, 0, 0, TAU);
        context.fill();
      }
      context.beginPath();
      context.arc(0, 0, 17, 0, TAU);
      context.stroke();
    });
  }

  toggleFullscreen() {
    if (this.scale.isFullscreen) this.scale.stopFullscreen();
    else this.scale.startFullscreen();
  }
}
