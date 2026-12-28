import type { LevelConfig, LevelPalette } from "../content/levels";
import { mulberry32 } from "../random";

/**
 * Everything the gardens are painted with. Plain canvas 2D, no Phaser and no
 * image files, so the same painters also draw the map cards and the dialogs.
 */

type Ctx = CanvasRenderingContext2D;

export const VIEW = { width: 1280, height: 720 };
/** Silhouette layers are wider than the view so that parallax never shows an edge. */
export const LAYER_WIDTH = 1400;
export const FLOWER_SIZE = 256;

export type MoteStyle = "rise" | "bubble" | "spore" | "snow" | "twinkle" | "ember";

export interface Scenery {
  /** Vertical sky gradient. The page behind the canvas uses the same colours. */
  top: string;
  mid: string;
  horizon: string;
  ground: string;
  motes: MoteStyle;
  light: "mist" | "shafts" | "aurora" | "rays";
}

const SCENERY: Record<number, Scenery> = {
  1: { top: "#0a2230", mid: "#1c4a50", horizon: "#7a8468", ground: "#061715", motes: "rise", light: "mist" },
  2: { top: "#13506a", mid: "#10395a", horizon: "#0a2442", ground: "#030d1a", motes: "bubble", light: "shafts" },
  3: { top: "#081009", mid: "#213c27", horizon: "#456536", ground: "#070e07", motes: "spore", light: "shafts" },
  4: { top: "#090920", mid: "#1c1942", horizon: "#3a3270", ground: "#060617", motes: "snow", light: "aurora" },
  5: { top: "#070a1c", mid: "#182345", horizon: "#3a486e", ground: "#060a15", motes: "twinkle", light: "mist" },
  6: { top: "#25100d", mid: "#5c281e", horizon: "#97502f", ground: "#190907", motes: "ember", light: "rays" },
};

export const getScenery = (id: number): Scenery => SCENERY[id] ?? SCENERY[1];

export const SKY_STOPS = [0, 0.45, 0.8, 1] as const;

export function rgba(hex: string, alpha: number) {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${value >> 16},${(value >> 8) & 255},${value & 255},${alpha})`;
}

function mix(a: string, b: string, amount: number) {
  const from = parseInt(a.slice(1), 16);
  const to = parseInt(b.slice(1), 16);
  const channel = (shift: number) =>
    Math.round(((from >> shift) & 255) * (1 - amount) + ((to >> shift) & 255) * amount);
  return `#${((1 << 24) | (channel(16) << 16) | (channel(8) << 8) | channel(0)).toString(16).slice(1)}`;
}

function glow(ctx: Ctx, x: number, y: number, radius: number, color: string, alpha: number) {
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, rgba(color, alpha));
  gradient.addColorStop(0.4, rgba(color, alpha * 0.36));
  gradient.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = gradient;
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
}

function skyGradient(ctx: Ctx, scenery: Scenery) {
  const gradient = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  [scenery.top, scenery.mid, scenery.horizon, scenery.ground].forEach((color, index) =>
    gradient.addColorStop(SKY_STOPS[index], color),
  );
  return gradient;
}

function stars(ctx: Ctx, random: () => number, count: number, maxY: number, color: string) {
  for (let index = 0; index < count; index += 1) {
    const x = random() * VIEW.width;
    const y = random() ** 1.3 * maxY;
    const size = 0.4 + random() ** 4 * 1.7;
    ctx.fillStyle = rgba(color, 0.25 + random() * 0.6);
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
    if (size > 1.4) glow(ctx, x, y, size * 8, color, 0.22);
  }
}

// ---------------------------------------------------------------- sky

export function paintSky(ctx: Ctx, config: LevelConfig) {
  const scenery = getScenery(config.id);
  const { palette } = config;
  const random = mulberry32(config.seed);
  ctx.fillStyle = skyGradient(ctx, scenery);
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);

  switch (config.id) {
    case 1: {
      // Low morning sun behind the hills.
      glow(ctx, 930, 540, 760, "#ff9f7a", 0.3);
      glow(ctx, 930, 530, 520, palette.warm, 0.36);
      glow(ctx, 930, 530, 150, "#fff1d6", 0.5);
      glow(ctx, 260, 330, 420, palette.glow, 0.12);
      break;
    }
    case 2: {
      glow(ctx, 640, -80, 760, palette.accent, 0.3);
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      ctx.lineCap = "round";
      // Light refracting on the underside of the surface.
      for (let row = 0; row < 9; row += 1) {
        ctx.strokeStyle = rgba(palette.accent, 0.17 - row * 0.016);
        ctx.lineWidth = 2.6 - row * 0.2;
        ctx.beginPath();
        for (let x = 0; x <= VIEW.width; x += 10) {
          const y =
            12 + row * row * 1.7 + row * 6 +
            Math.sin(x * 0.021 + row * 1.9) * (4 + row) +
            Math.sin(x * 0.047 + row * 3.1) * 3;
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 3: {
      glow(ctx, 640, 380, 560, palette.glow, 0.3);
      glow(ctx, 640, 210, 330, palette.warm, 0.34);
      // Distant trunks in the mist behind the arches.
      for (let index = 0; index < 26; index += 1) {
        const x = random() * VIEW.width;
        const width = 7 + random() * 22;
        const trunk = ctx.createLinearGradient(0, 60, 0, 640);
        trunk.addColorStop(0, rgba(scenery.top, 0.5));
        trunk.addColorStop(1, rgba(scenery.top, 0));
        ctx.fillStyle = trunk;
        ctx.fillRect(x, 0, width, 640);
      }
      break;
    }
    case 4: {
      stars(ctx, random, 260, 500, "#efe9ff");
      glow(ctx, 640, 560, 640, palette.glow, 0.16);
      break;
    }
    case 5: {
      // The Milky Way: many faint clouds along one diagonal.
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      for (let index = 0; index < 46; index += 1) {
        const along = index / 45;
        const x = -60 + along * 1400;
        const y = 470 - along * 430 + (random() - 0.5) * 90;
        glow(ctx, x, y, 70 + random() * 130, index % 3 ? palette.mist : palette.glow, 0.07 + random() * 0.05);
      }
      ctx.restore();
      stars(ctx, random, 420, 610, "#fdf6e0");
      paintConstellations(ctx, palette);
      break;
    }
    default: {
      glow(ctx, 640, 500, 720, palette.glow, 0.36);
      glow(ctx, 640, 520, 260, palette.accent, 0.4);
      break;
    }
  }
}

function paintConstellations(ctx: Ctx, palette: LevelPalette) {
  const figures = [
    [[150, 170], [235, 120], [310, 165], [400, 140], [455, 215]],
    [[850, 115], [925, 180], [1015, 160], [1080, 230], [1010, 290], [925, 180]],
    [[540, 60], [610, 105], [700, 70]],
  ];
  for (const figure of figures) {
    ctx.strokeStyle = rgba(palette.glow, 0.2);
    ctx.lineWidth = 1;
    ctx.beginPath();
    figure.forEach(([x, y], index) => (index ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();
    for (const [x, y] of figure) {
      glow(ctx, x, y, 16, palette.glow, 0.5);
      ctx.fillStyle = palette.accent;
      ctx.beginPath();
      ctx.arc(x, y, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---------------------------------------------------------------- silhouettes

function ridge(ctx: Ctx, base: number, height: number, frequency: number, phase: number, color: string, rim?: string) {
  const at = (x: number) =>
    base -
    Math.sin(x * frequency + phase) * height -
    Math.sin(x * frequency * 2.3 + phase * 1.7) * height * 0.34;
  ctx.beginPath();
  ctx.moveTo(0, VIEW.height);
  for (let x = 0; x <= LAYER_WIDTH; x += 8) ctx.lineTo(x, at(x));
  ctx.lineTo(LAYER_WIDTH, VIEW.height);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  if (!rim) return;
  ctx.strokeStyle = rim;
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  for (let x = 0; x <= LAYER_WIDTH; x += 8) (x ? ctx.lineTo(x, at(x)) : ctx.moveTo(x, at(x)));
  ctx.stroke();
}

function blade(ctx: Ctx, x: number, base: number, height: number, lean: number, width: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x - width, base);
  ctx.quadraticCurveTo(x - width * 0.4 + lean * 0.2, base - height * 0.6, x + lean, base - height);
  ctx.quadraticCurveTo(x + width * 0.8 + lean * 0.3, base - height * 0.5, x + width, base);
  ctx.fill();
}

/** Taller towards the sides, so that the middle stays free for playing. */
const sideWeight = (x: number) => 0.3 + 0.7 * Math.abs(x / LAYER_WIDTH - 0.5) * 2;

export function paintMiddle(ctx: Ctx, config: LevelConfig) {
  const scenery = getScenery(config.id);
  const { palette } = config;
  const haze = (amount: number) => mix(scenery.horizon, scenery.ground, amount);

  switch (config.id) {
    case 1:
      ridge(ctx, 560, 38, 0.0052, 0.4, haze(0.28), rgba(palette.warm, 0.2));
      ridge(ctx, 606, 26, 0.0081, 2.2, haze(0.52), rgba(palette.glow, 0.13));
      ridge(ctx, 650, 18, 0.0112, 4.1, haze(0.74));
      break;
    case 2:
      ridge(ctx, 610, 46, 0.0068, 1.1, haze(0.35));
      ridge(ctx, 655, 32, 0.0124, 3.4, haze(0.65), rgba(palette.glow, 0.12));
      break;
    case 3: {
      // A row of stone arches, cut out of one dark wall.
      ctx.fillStyle = haze(0.62);
      ctx.beginPath();
      ctx.rect(0, 0, LAYER_WIDTH, VIEW.height);
      for (const [x, half, topY] of [[700, 330, 92], [205, 128, 200], [1195, 128, 200]]) {
        const spring = topY + half * 0.86;
        ctx.moveTo(x - half, VIEW.height);
        ctx.lineTo(x - half, spring);
        ctx.bezierCurveTo(x - half, topY + half * 0.24, x - half * 0.42, topY, x, topY - 12);
        ctx.bezierCurveTo(x + half * 0.42, topY, x + half, topY + half * 0.24, x + half, spring);
        ctx.lineTo(x + half, VIEW.height);
        ctx.closePath();
      }
      ctx.fill("evenodd");
      ctx.strokeStyle = rgba(palette.glow, 0.16);
      ctx.lineWidth = 2;
      ctx.stroke();
      ridge(ctx, 640, 20, 0.0105, 0.8, haze(0.72), rgba(palette.glow, 0.16));
      break;
    }
    case 4: {
      const peaks = (base: number, height: number, step: number, seed: number, color: string, snow: number) => {
        const random = mulberry32(seed);
        for (let x = -step; x < LAYER_WIDTH + step; x += step) {
          const cx = x + random() * step * 0.6;
          const top = base - height * (0.5 + random() * 0.5);
          const half = step * (0.8 + random() * 0.4);
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.moveTo(cx - half, VIEW.height);
          ctx.lineTo(cx - half, base + 20);
          ctx.lineTo(cx, top);
          ctx.lineTo(cx + half, base + 20);
          ctx.lineTo(cx + half, VIEW.height);
          ctx.fill();
          // Moonlit side.
          const light = ctx.createLinearGradient(cx, top, cx - half * 0.4, base);
          light.addColorStop(0, rgba(palette.accent, snow));
          light.addColorStop(1, rgba(palette.accent, 0));
          ctx.fillStyle = light;
          ctx.beginPath();
          ctx.moveTo(cx, top);
          ctx.lineTo(cx - half, base + 20);
          ctx.lineTo(cx - half * 0.22, base + 20);
          ctx.closePath();
          ctx.fill();
        }
      };
      peaks(560, 170, 190, 77, haze(0.3), 0.26);
      peaks(620, 110, 150, 31, haze(0.58), 0.16);
      break;
    }
    case 5:
      ridge(ctx, 560, 34, 0.0061, 5.1, haze(0.22), rgba(palette.warm, 0.16));
      ridge(ctx, 600, 24, 0.0046, 2.6, haze(0.45), rgba(palette.glow, 0.14));
      ridge(ctx, 645, 20, 0.0079, 0.7, haze(0.72));
      break;
    default:
      ridge(ctx, 580, 34, 0.0049, 3.5, haze(0.24), rgba(palette.accent, 0.3));
      ridge(ctx, 622, 28, 0.0071, 1.2, haze(0.5), rgba(palette.glow, 0.2));
      ridge(ctx, 662, 16, 0.0105, 5.2, haze(0.76));
      break;
  }
}

export function paintNear(ctx: Ctx, config: LevelConfig) {
  const scenery = getScenery(config.id);
  const { palette } = config;
  const random = mulberry32(config.seed + 5);
  const ground = scenery.ground;
  const base = VIEW.height + 4;

  // Solid ground at the very bottom: it continues into the page below the canvas.
  const floor = ctx.createLinearGradient(0, 640, 0, 720);
  floor.addColorStop(0, rgba(ground, 0));
  floor.addColorStop(1, ground);
  ctx.fillStyle = floor;
  ctx.fillRect(0, 640, LAYER_WIDTH, 80);

  switch (config.id) {
    case 1:
      for (let index = 0; index < 330; index += 1) {
        const x = random() * LAYER_WIDTH;
        const height = (40 + random() * 105) * sideWeight(x) + 14;
        const lean = (random() - 0.5) * 46;
        blade(ctx, x, base, height, lean, 1.6 + random() * 2.2, mix(ground, scenery.mid, random() * 0.34));
        if (random() < 0.16) {
          // Dew on the tip.
          glow(ctx, x + lean, base - height, 13, palette.accent, 0.5);
          ctx.fillStyle = "#f4fff9";
          ctx.beginPath();
          ctx.arc(x + lean, base - height, 1.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    case 2:
      for (let index = 0; index < 46; index += 1) {
        const x = random() * LAYER_WIDTH;
        const height = (90 + random() * 330) * sideWeight(x) ** 2;
        const color = mix(ground, scenery.mid, random() * 0.42);
        const sway = random() * 6;
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 3 + random() * 3;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x, base);
        for (let y = 0; y <= height; y += 9) {
          const px = x + Math.sin(y * 0.022 + sway) * 13;
          ctx.lineTo(px, base - y);
        }
        ctx.stroke();
        for (let y = 26; y < height; y += 21) {
          const px = x + Math.sin(y * 0.022 + sway) * 13;
          const side = (y / 21) % 2 < 1 ? 1 : -1;
          ctx.beginPath();
          ctx.ellipse(px + side * 11, base - y - 5, 14, 4, side * -0.62, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      break;
    case 3: {
      for (let index = 0; index < 62; index += 1) {
        // Vines hanging from the vault.
        const x = random() * LAYER_WIDTH;
        const length = (40 + random() * 230) * sideWeight(x) ** 1.6;
        const color = mix(ground, scenery.mid, 0.12 + random() * 0.5);
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(x, -4);
        ctx.quadraticCurveTo(x + 9, length * 0.5, x, length);
        ctx.stroke();
        for (let y = 8; y < length; y += 11) {
          const side = Math.round(y / 11) % 2 ? 1 : -1;
          ctx.beginPath();
          ctx.ellipse(x + side * 5 + 4 * Math.sin((y / length) * Math.PI), y, 5.5, 2.8, side * 0.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (let index = 0; index < 34; index += 1) {
        // Moss cushions.
        const x = random() * LAYER_WIDTH;
        const radius = 34 + random() * 78 * sideWeight(x);
        const y = base + radius * 0.34;
        const fill = ctx.createRadialGradient(x, y - radius * 0.7, 2, x, y, radius);
        fill.addColorStop(0, mix(ground, palette.mist, 0.4));
        fill.addColorStop(1, ground);
        ctx.fillStyle = fill;
        ctx.beginPath();
        ctx.arc(x, y, radius, Math.PI, 0);
        ctx.fill();
      }
      for (let index = 0; index < 17; index += 1) {
        // Small glowing mushrooms.
        const x = random() * LAYER_WIDTH;
        const height = 16 + random() * 34 * sideWeight(x);
        const y = base - 12 - random() * 24;
        const cap = height * 0.42;
        glow(ctx, x, y - height, cap * 4, palette.glow, 0.34);
        ctx.strokeStyle = rgba(palette.accent, 0.5);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y - height);
        ctx.stroke();
        ctx.fillStyle = mix(palette.glow, palette.mist, 0.35);
        ctx.beginPath();
        ctx.ellipse(x, y - height, cap, cap * 0.72, 0, Math.PI, 0);
        ctx.fill();
      }
      break;
    }
    case 4:
      for (let index = 0; index < 74; index += 1) {
        // Spruces.
        const x = random() * LAYER_WIDTH;
        const height = (70 + random() * 210) * sideWeight(x) ** 1.4 + 18;
        const half = height * 0.19;
        ctx.fillStyle = mix(ground, scenery.mid, random() * 0.36);
        const tiers = 6;
        for (let tier = 0; tier < tiers; tier += 1) {
          const top = base - height + (tier / tiers) * height * 0.9;
          const width = half * (0.28 + (tier / tiers) * 0.85);
          ctx.beginPath();
          ctx.moveTo(x, top);
          ctx.lineTo(x + width, top + height * 0.25);
          ctx.quadraticCurveTo(x, top + height * 0.19, x - width, top + height * 0.25);
          ctx.fill();
        }
      }
      break;
    case 5:
      for (let index = 0; index < 280; index += 1) {
        const x = random() * LAYER_WIDTH;
        const height = (46 + random() * 140) * sideWeight(x) + 12;
        const lean = 8 + random() * 34;
        blade(ctx, x, base, height, lean, 1.1 + random() * 1.4, mix(ground, scenery.mid, random() * 0.42));
        if (random() < 0.15) {
          // Seed heads that hold a little starlight.
          const tipX = x + lean;
          const tipY = base - height;
          glow(ctx, tipX, tipY, 17, index % 3 ? palette.glow : palette.warm, 0.46);
          ctx.strokeStyle = rgba(palette.accent, 0.55);
          ctx.lineWidth = 0.8;
          for (let ray = 0; ray < 8; ray += 1) {
            const angle = (ray / 8) * Math.PI * 2;
            ctx.beginPath();
            ctx.moveTo(tipX, tipY);
            ctx.lineTo(tipX + Math.cos(angle) * 5, tipY + Math.sin(angle) * 5);
            ctx.stroke();
          }
        }
      }
      break;
    default:
      for (let index = 0; index < 190; index += 1) {
        const x = random() * LAYER_WIDTH;
        const height = (30 + random() * 86) * sideWeight(x) + 10;
        blade(ctx, x, base, height, (random() - 0.5) * 34, 1.6 + random() * 2, mix(ground, scenery.mid, random() * 0.32));
      }
      for (let index = 0; index < 20; index += 1) {
        // Sunflowers turned towards the light.
        const x = random() * LAYER_WIDTH;
        const weight = sideWeight(x);
        if (weight < 0.52) continue;
        const height = (90 + random() * 150) * weight;
        const lean = (700 - x) * 0.03;
        const size = 13 + random() * 12;
        const tint = mix(ground, scenery.mid, random() * 0.3);
        ctx.strokeStyle = tint;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x, base);
        ctx.quadraticCurveTo(x, base - height * 0.6, x + lean, base - height);
        ctx.stroke();
        ctx.fillStyle = mix(tint, palette.glow, 0.24);
        for (let petal = 0; petal < 14; petal += 1) {
          const angle = (petal / 14) * Math.PI * 2;
          ctx.beginPath();
          ctx.ellipse(
            x + lean + Math.cos(angle) * size * 0.8,
            base - height + Math.sin(angle) * size * 0.8,
            size * 0.62, size * 0.2, angle, 0, Math.PI * 2,
          );
          ctx.fill();
        }
        ctx.fillStyle = tint;
        ctx.beginPath();
        ctx.arc(x + lean, base - height, size * 0.58, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
  }
}

/** Fades the left and right edge into the same sky gradient that the page uses. */
export function paintEdges(ctx: Ctx, config: LevelConfig) {
  ctx.fillStyle = skyGradient(ctx, getScenery(config.id));
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.globalCompositeOperation = "destination-in";
  const mask = ctx.createLinearGradient(0, 0, VIEW.width, 0);
  mask.addColorStop(0, "rgba(0,0,0,1)");
  mask.addColorStop(0.085, "rgba(0,0,0,0)");
  mask.addColorStop(0.915, "rgba(0,0,0,0)");
  mask.addColorStop(1, "rgba(0,0,0,1)");
  ctx.fillStyle = mask;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  ctx.globalCompositeOperation = "source-over";
}

// ---------------------------------------------------------------- moving light

export const LIGHT_SIZE = {
  mist: { width: 700, height: 220 },
  shafts: { width: 220, height: 760 },
  aurora: { width: 900, height: 420 },
  rays: { width: 1000, height: 1000 },
};

/** White on transparent; the scene tints it. */
export function paintLight(ctx: Ctx, kind: Scenery["light"], seed: number) {
  const { width, height } = LIGHT_SIZE[kind];
  const random = mulberry32(seed);
  if (kind === "mist") {
    for (let index = 0; index < 16; index += 1) {
      const radius = 60 + random() * 50;
      glow(
        ctx,
        radius + random() * (width - radius * 2),
        height / 2 + (random() - 0.5) * (height - radius * 2),
        radius, "#ffffff", 0.16,
      );
    }
    return;
  }
  if (kind === "rays") {
    const middle = width / 2;
    for (let index = 0; index < 44; index += 1) {
      const angle = (index / 44) * Math.PI * 2 + random() * 0.1;
      const length = middle * (0.6 + random() * 0.4);
      const spread = 0.02 + random() * 0.045;
      const gradient = ctx.createRadialGradient(middle, middle, 40, middle, middle, length);
      gradient.addColorStop(0, "rgba(255,255,255,0.3)");
      gradient.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = gradient;
      for (const wide of [1, 0.6, 0.3]) {
        ctx.beginPath();
        ctx.moveTo(middle, middle);
        ctx.arc(middle, middle, length, angle - spread * wide, angle + spread * wide);
        ctx.fill();
      }
    }
    return;
  }
  // Curtains and shafts are built from soft one pixel columns.
  for (let x = 0; x < width; x += 1) {
    const across = Math.sin((x / width) * Math.PI);
    let bottom = height;
    let top = 0;
    let alpha = across ** 2 * 0.34;
    if (kind === "aurora") {
      bottom = height * 0.8 + Math.sin(x * 0.011 + seed) * 48 + Math.sin(x * 0.027 + seed * 2) * 20;
      top = bottom - 250 - Math.sin(x * 0.017 + seed * 3) * 70;
      const folds = 0.62 + Math.sin(x * 0.06 + seed) * 0.2 + Math.sin(x * 0.143 + seed * 5) * 0.18;
      alpha = Math.min(1, across * 1.7) * folds * 0.72;
    }
    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    if (kind === "aurora") {
      gradient.addColorStop(0, "rgba(255,255,255,0)");
      gradient.addColorStop(0.62, `rgba(255,255,255,${alpha * 0.42})`);
      gradient.addColorStop(0.9, `rgba(255,255,255,${alpha})`);
      gradient.addColorStop(1, "rgba(255,255,255,0)");
    } else {
      gradient.addColorStop(0, `rgba(255,255,255,${alpha})`);
      gradient.addColorStop(1, "rgba(255,255,255,0)");
    }
    ctx.fillStyle = gradient;
    ctx.fillRect(x, top, 1, bottom - top);
  }
}

// ---------------------------------------------------------------- flowers

type Shape = "round" | "pointed" | "crystal" | "heart";

function petal(ctx: Ctx, angle: number, start: number, length: number, width: number, shape: Shape, from: string, to: string) {
  ctx.save();
  ctx.rotate(angle);
  ctx.translate(start, 0);
  const gradient = ctx.createLinearGradient(0, 0, length, 0);
  gradient.addColorStop(0, rgba(from, 0.95));
  gradient.addColorStop(1, rgba(to, 0.92));
  ctx.fillStyle = gradient;
  ctx.strokeStyle = rgba("#ffffff", 0.3);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  if (shape === "round") {
    ctx.bezierCurveTo(length * 0.35, -width, length, -width * 0.95, length, 0);
    ctx.bezierCurveTo(length, width * 0.95, length * 0.35, width, 0, 0);
  } else if (shape === "pointed") {
    ctx.bezierCurveTo(length * 0.3, -width, length * 0.72, -width * 0.8, length, 0);
    ctx.bezierCurveTo(length * 0.72, width * 0.8, length * 0.3, width, 0, 0);
  } else if (shape === "crystal") {
    ctx.lineTo(length * 0.62, -width * 0.6);
    ctx.lineTo(length, 0);
    ctx.lineTo(length * 0.62, width * 0.6);
  } else {
    ctx.bezierCurveTo(length * 0.3, -width * 1.1, length * 1.05, -width * 1.2, length * 0.84, 0);
    ctx.bezierCurveTo(length * 1.05, width * 1.2, length * 0.3, width * 1.1, 0, 0);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = rgba(from, 0.5);
  ctx.beginPath();
  ctx.moveTo(length * 0.12, 0);
  ctx.lineTo(length * 0.78, 0);
  ctx.stroke();
  ctx.restore();
}

function ringOf(count: number, draw: (angle: number, index: number) => void) {
  for (let index = 0; index < count; index += 1) draw((index / count) * Math.PI * 2, index);
}

function dot(ctx: Ctx, x: number, y: number, radius: number, color: string) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

/** Each garden grows its own species. The layers open one after another. */
export function paintFlower(ctx: Ctx, config: LevelConfig, layer: "outer" | "inner", variant = 0) {
  const { accent, mist } = config.palette;
  // The second variant leans towards the garden's warm colour.
  const main = variant ? mix(config.palette.glow, config.palette.warm, 0.62) : config.palette.glow;
  const warm = variant ? mix(config.palette.warm, config.palette.glow, 0.45) : config.palette.warm;
  const outer = layer === "outer";
  const shade = mix(main, mist, 0.7);
  ctx.save();
  ctx.translate(FLOWER_SIZE / 2, FLOWER_SIZE / 2);

  switch (config.id) {
    case 1: // Dew bell
      if (outer) {
        ringOf(8, (angle) => petal(ctx, angle, 10, 92, 30, "round", shade, accent));
        ringOf(8, (angle) => {
          dot(ctx, Math.cos(angle) * 88, Math.sin(angle) * 88, 5, "rgba(255,255,255,0.55)");
          dot(ctx, Math.cos(angle) * 88 - 1.5, Math.sin(angle) * 88 - 1.5, 2, "#ffffff");
        });
      } else {
        ringOf(6, (angle) => petal(ctx, angle, 6, 46, 17, "round", mix(warm, main, 0.25), "#fff3df"));
        ringOf(9, (angle) => dot(ctx, Math.cos(angle) * 14, Math.sin(angle) * 14, 3, warm));
        dot(ctx, 0, 0, 9, "#fff0d2");
      }
      break;
    case 2: // Water lily
      if (outer) {
        ringOf(11, (angle) => petal(ctx, angle, 8, 108, 21, "pointed", mix(mist, main, 0.3), main));
        ringOf(11, (angle) => petal(ctx, angle + Math.PI / 11, 8, 84, 19, "pointed", shade, accent));
      } else {
        ringOf(9, (angle) => petal(ctx, angle, 5, 58, 14, "pointed", main, "#f2ffff"));
        ringOf(14, (angle) => {
          ctx.strokeStyle = warm;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(Math.cos(angle) * 21, Math.sin(angle) * 21);
          ctx.stroke();
          dot(ctx, Math.cos(angle) * 22, Math.sin(angle) * 22, 2.8, "#ffe6c8");
        });
        dot(ctx, 0, 0, 8, warm);
      }
      break;
    case 3: // Fern rosette with clover
      if (outer) {
        ringOf(9, (angle) => {
          ctx.save();
          ctx.rotate(angle);
          ctx.strokeStyle = shade;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.moveTo(6, 0);
          ctx.quadraticCurveTo(62, -7, 112, 7);
          ctx.stroke();
          for (let step = 0; step < 11; step += 1) {
            const along = 20 + step * 8.4;
            const size = 17 * Math.sin(((step + 2) / 14) * Math.PI);
            for (const side of [-1, 1]) {
              ctx.fillStyle = rgba(mix(shade, accent, step / 11), 0.92);
              ctx.beginPath();
              ctx.ellipse(along + size * 0.32, side * size * 0.62, size * 0.74, 3.6, side * 0.95, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        });
      } else {
        ringOf(4, (angle) => petal(ctx, angle + Math.PI / 4, 2, 48, 25, "heart", shade, accent));
        ringOf(7, (angle) => dot(ctx, Math.cos(angle) * 11, Math.sin(angle) * 11, 3.4, warm));
        dot(ctx, 0, 0, 6, "#fff0cc");
      }
      break;
    case 4: // Ice crystal
      if (outer) {
        ringOf(6, (angle) => {
          petal(ctx, angle, 12, 106, 22, "crystal", mix(mist, main, 0.4), accent);
          ctx.save();
          ctx.rotate(angle);
          ctx.strokeStyle = rgba(warm, 0.75);
          ctx.lineWidth = 1.6;
          for (const at of [58, 80]) {
            for (const side of [-1, 1]) {
              ctx.beginPath();
              ctx.moveTo(at, 0);
              ctx.lineTo(at + 18, side * 20);
              ctx.stroke();
            }
          }
          ctx.restore();
        });
        ringOf(6, (angle) => petal(ctx, angle + Math.PI / 6, 12, 66, 17, "crystal", shade, main));
      } else {
        ringOf(6, (angle) => petal(ctx, angle + Math.PI / 6, 3, 42, 16, "crystal", mix(warm, main, 0.35), "#ecfffa"));
        dot(ctx, 0, 0, 8, "#f4fffb");
      }
      break;
    case 5: // Star seed head
      if (outer) {
        ringOf(34, (angle, index) => {
          const length = index % 2 ? 104 : 82;
          ctx.strokeStyle = rgba(accent, 0.5);
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(angle) * 14, Math.sin(angle) * 14);
          ctx.lineTo(Math.cos(angle) * length, Math.sin(angle) * length);
          ctx.stroke();
          ctx.save();
          ctx.translate(Math.cos(angle) * length, Math.sin(angle) * length);
          ctx.rotate(angle);
          const tip = index % 2 ? main : warm;
          ringOf(4, (ray) => petal(ctx, ray, 0, index % 2 ? 10 : 7, 2.6, "pointed", "#ffffff", tip));
          ctx.restore();
        });
      } else {
        ringOf(5, (angle) => petal(ctx, angle - Math.PI / 2, 0, 58, 19, "pointed", mix(main, mist, 0.2), "#fffbe6"));
        ringOf(5, (angle) => petal(ctx, angle - Math.PI / 2 + Math.PI / 5, 0, 34, 12, "pointed", warm, "#effaff"));
        dot(ctx, 0, 0, 8, "#ffffff");
      }
      break;
    default: // Sun bloom
      if (outer) {
        ringOf(18, (angle) => petal(ctx, angle, 24, 92, 13, "pointed", warm, main));
        ringOf(18, (angle) => petal(ctx, angle + Math.PI / 18, 20, 74, 13, "pointed", mix(warm, mist, 0.35), accent));
      } else {
        ringOf(14, (angle) => petal(ctx, angle, 18, 34, 9, "pointed", mix(main, mist, 0.3), "#fff2cf"));
        dot(ctx, 0, 0, 29, mix(mist, "#2a110b", 0.45));
        // Seeds on the golden angle, like in a real sunflower.
        for (let index = 1; index < 70; index += 1) {
          const angle = index * 2.39996;
          const radius = Math.sqrt(index) * 3.2;
          dot(ctx, Math.cos(angle) * radius, Math.sin(angle) * radius, 1.5, index % 3 ? main : accent);
        }
      }
      break;
  }
  ctx.restore();
}

// ---------------------------------------------------------------- pictures for the menus

const pictureCache = new Map<string, HTMLCanvasElement>();

/** Canvases can only be in one place, so every caller gets a fresh copy of the cached picture. */
function picture(key: string, width: number, height: number, paint: (ctx: Ctx) => void) {
  let source = pictureCache.get(key);
  if (!source) {
    source = document.createElement("canvas");
    source.width = width;
    source.height = height;
    paint(source.getContext("2d")!);
    pictureCache.set(key, source);
  }
  const copy = document.createElement("canvas");
  copy.width = width;
  copy.height = height;
  copy.getContext("2d")!.drawImage(source, 0, 0);
  copy.setAttribute("aria-hidden", "true");
  return copy;
}

export function flowerPicture(config: LevelConfig) {
  return picture(`flower-${config.id}`, FLOWER_SIZE, FLOWER_SIZE, (ctx) => {
    paintFlower(ctx, config, "outer");
    paintFlower(ctx, config, "inner");
  });
}

export function gardenPicture(config: LevelConfig) {
  const scale = 0.4;
  return picture(`garden-${config.id}`, VIEW.width * scale, VIEW.height * scale, (ctx) => {
    ctx.scale(scale, scale);
    paintSky(ctx, config);
    const { light } = getScenery(config.id);
    if (light === "aurora" || light === "rays") {
      const { width, height } = LIGHT_SIZE[light];
      const layer = document.createElement("canvas");
      layer.width = width;
      layer.height = height;
      const layerCtx = layer.getContext("2d")!;
      paintLight(layerCtx, light, 2);
      layerCtx.globalCompositeOperation = "source-in";
      layerCtx.fillStyle = light === "aurora" ? config.palette.warm : config.palette.glow;
      layerCtx.fillRect(0, 0, width, height);
      ctx.save();
      ctx.globalCompositeOperation = "screen";
      if (light === "aurora") ctx.drawImage(layer, 60, 0, 1160, 470);
      else ctx.drawImage(layer, 40, -80, 1200, 1200);
      ctx.restore();
    }
    ctx.translate(-(LAYER_WIDTH - VIEW.width) / 2, 0);
    paintMiddle(ctx, config);
    paintNear(ctx, config);
  });
}
