import Phaser from "phaser";
import "./styles.css";
import { getLevels } from "./content/levels";
import { STRINGS, loadLang, saveLang, type Lang } from "./content/i18n";
import { AudioEngine } from "./audio/AudioEngine";
import { CalmModel, FREE_FLOWER_LIMIT, type CalmEvent, type GameMode, type Point } from "./game/CalmModel";
import { CalmScene } from "./game/CalmScene";
import { inputBridge } from "./game/input";
import { SKY_STOPS, flowerPicture, gardenPicture, getScenery } from "./game/scenery";
import { readSetting, writeSetting } from "./storage";

declare global {
  interface Window {
    render_game_to_text: () => string;
    advanceTime: (ms: number) => void;
  }
}

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;

let lang: Lang = loadLang();
let LEVELS = getLevels(lang);
let t = STRINGS[lang];

const model = new CalmModel(lang);
const audio = new AudioEngine();

const welcome = $("#welcome");
const hud = $("#hud");
const levelComplete = $("#level-complete");
const journeyComplete = $("#journey-complete");
const pauseScreen = $("#pause-screen");
const gardenMap = $("#garden-map");
const breathButton = $("#breath-button");
const breathLabel = $("#breath-label");
const abilityChip = $("#ability-chip");
const abilityText = $("#ability-text");
const statusLive = $("#status-live");
const levelIntro = $("#level-intro");
const phaseNote = $("#phase-note");
const beginButton = $("#begin-button");
const continueButton = $("#continue-button");

const savedUnlocked = Number(readSetting("hehku-unlocked") ?? "0");
let highestUnlocked = Number.isFinite(savedUnlocked) ? Math.max(0, Math.min(5, Math.floor(savedUnlocked))) : 0;
let currentLevel = 0;
let pausedFrom: GameMode = "playing";
let overlayTimer = 0;
let introTimer = 0;
let noteTimer = 0;
/** The mode being played, and the mode that the map would start. */
let freeMode = false;
let mapFree = false;
const savedMotion = readSetting("hehku-reduced-motion");
let motionReduced =
  savedMotion === null
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : savedMotion === "true";
let muted = readSetting("hehku-muted") === "true";

inputBridge.reducedMotion = motionReduced;
document.body.classList.toggle("reduced-motion", motionReduced);
audio.setMuted(muted);

function refreshBreathLabel() {
  const inhaling = model.state.inhaling;
  breathButton.classList.toggle("is-inhaling", inhaling);
  breathLabel.textContent = inhaling ? t.breathOut : t.breathIn;
  breathButton.setAttribute("aria-label", inhaling ? t.breathAriaOut : t.breathAriaIn);
}

function refreshPulseChip() {
  if (model.config.id < 3 || abilityChip.hidden) return;
  const cooldown = model.state.pulseCooldown;
  abilityChip.classList.toggle("cooling", cooldown > 0);
  const text =
    cooldown > 0 ? t.pulseRecharging(Math.ceil(cooldown)) : (model.config.abilityHint ?? t.pulseReady);
  // Called every frame, so touch the DOM only when the text changes.
  if (abilityText.textContent !== text) abilityText.textContent = text;
}

function refreshProgress(open?: number, total?: number, carried?: number) {
  const blossoms = model.state.blossoms;
  const o = open ?? blossoms.filter((blossom) => blossom.open).length;
  const tot = total ?? blossoms.length;
  const c = carried ?? model.state.carried;
  $("#progress-fill").style.width = `${tot === 0 ? 0 : (o / tot) * 100}%`;
  $("#progress-label").textContent = model.state.free ? t.freeProgress(o, c) : t.progress(o, tot, c);
}

// The world is 1280x720 units; draw it with as many pixels as the screen can show.
const maxScale = window.matchMedia("(pointer: coarse)").matches ? 1.5 : 2;
const renderScale = Math.max(
  1,
  Math.min(maxScale, (Math.max(screen.width, screen.height) * window.devicePixelRatio) / 1280),
);
const gameSize = { width: Math.round(1280 * renderScale), height: Math.round(720 * renderScale) };

const scene = new CalmScene(model, {
  onProgress: (open, total, carried) => {
    refreshProgress(open, total, carried);
  },
  onEvent: (event) => handleGameEvent(event),
  onBreathing: () => {
    refreshBreathLabel();
    audio.setBreathing(model.state.inhaling);
  },
  onPulseCooldown: () => {
    refreshPulseChip();
  },
  onDusk: (alpha) => {
    $("#app").style.setProperty("--dusk", String(alpha));
  },
}, renderScale);

const phaser = new Phaser.Game({
  type: Phaser.AUTO,
  parent: "game-shell",
  ...gameSize,
  transparent: true,
  antialias: true,
  pixelArt: false,
  render: {
    antialias: true,
    roundPixels: false,
    powerPreference: "high-performance",
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    ...gameSize,
    // The whole app, so the HUD and dialogs stay visible in fullscreen.
    fullscreenTarget: "app",
  },
  disableContextMenu: true,
  scene,
  input: {
    keyboard: true,
    mouse: true,
    touch: true,
    // One finger can hold the breath button while another one steers.
    activePointers: 3,
  },
});

function syncOverlayFocus() {
  const activeOverlay = document.querySelector<HTMLElement>(".overlay.active");
  for (const child of Array.from($("#app").children)) {
    if (child instanceof HTMLElement) {
      child.inert = activeOverlay !== null && child !== activeOverlay && child !== statusLive;
    }
  }
}

document.addEventListener("keydown", (event) => {
  if (event.key !== "Tab") return;
  const dialog = document.querySelector<HTMLElement>('.overlay.active[role="dialog"]');
  if (!dialog) return;
  const buttons = Array.from(dialog.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"))
    .filter((button) => !button.hidden && button.getClientRects().length > 0);
  const first = buttons[0];
  const last = buttons[buttons.length - 1];
  if (!first) return;
  const focused = document.activeElement;
  if (!dialog.contains(focused) || (event.shiftKey ? focused === first : focused === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
});

function show(element: HTMLElement) {
  element.classList.add("active");
  syncOverlayFocus();
}

function hide(element: HTMLElement) {
  element.classList.remove("active");
  syncOverlayFocus();
}

function updateLevelHeader() {
  const config = LEVELS[currentLevel];
  $("#level-number").textContent = freeMode
    ? t.freeName
    : `${t.gardenWord} ${String(config.id).padStart(2, "0")} / 06 · ${t.phaseWord} ${model.state.phase + 1} / ${config.phases.length}`;
  hud.classList.toggle("is-free", freeMode);
  $('[data-i18n="restart-label"]').textContent = freeMode ? t.freeRestartLabel : t.restartLabel;
  $("#level-name").textContent = config.name;
  abilityChip.hidden = config.id < 3;
  refreshColors();
}

/** The page around the canvas continues the sky and the ground of the garden. */
function refreshColors() {
  const { id, palette } = LEVELS[currentLevel];
  const { top, mid, horizon, ground } = getScenery(id);
  const sky = [top, mid, horizon, ground].map((color, index) => `${color} ${SKY_STOPS[index] * 100}%`);
  const style = document.documentElement.style;
  style.setProperty("--accent", palette.glow);
  style.setProperty("--accent-2", palette.warm);
  style.setProperty("--sky-top", top);
  style.setProperty("--ground", ground);
  style.setProperty("--sky", `linear-gradient(${sky.join(", ")})`);
}

function hideIntro() {
  clearTimeout(introTimer);
  clearTimeout(noteTimer);
  levelIntro.classList.remove("active");
  phaseNote.classList.remove("active");
}

function showPhase(phase: number) {
  hideIntro();
  const title = t.phaseTitle(phase + 1);
  const hint = LEVELS[currentLevel].phaseHints[phase - 1];
  $("#phase-title").textContent = title;
  $("#phase-text").textContent = hint;
  phaseNote.classList.add("active");
  noteTimer = window.setTimeout(hideIntro, 6000);
  statusLive.textContent = `${title}. ${hint}`;
}

// ---- the player's own gardens in the free mode

const gardenKey = (index: number) => `hehku-free-${index + 1}`;
/** Also in memory, so that a garden lasts for the session when storage is blocked. */
const gardens = new Map<number, Point[]>();

function loadGarden(index: number): Point[] {
  const known = gardens.get(index);
  if (known) return known;
  let garden: Point[] = [];
  try {
    const saved: unknown = JSON.parse(readSetting(gardenKey(index)) ?? "[]");
    if (Array.isArray(saved)) {
      garden = saved
        .filter((spot) => Number.isFinite(spot?.x) && Number.isFinite(spot?.y))
        .map(({ x, y }) => ({ x: Math.max(0, Math.min(1280, x)), y: Math.max(0, Math.min(720, y)) }))
        .slice(-FREE_FLOWER_LIMIT);
    }
  } catch {
    // Unreadable data: begin with an empty garden.
  }
  gardens.set(index, garden);
  return garden;
}

function saveGarden(index: number, garden: Point[]) {
  gardens.set(index, garden);
  writeSetting(gardenKey(index), JSON.stringify(garden));
}

function fillIntro() {
  const { realm, name, subtitle, unlock } = LEVELS[currentLevel];
  $("#intro-realm").textContent = freeMode ? t.freeName : realm;
  $("#intro-name").textContent = name;
  $("#intro-subtitle").textContent = freeMode ? t.freeIntro : subtitle;
  $("#intro-gift").textContent = unlock && !freeMode ? `✦ ${unlock}` : "";
}

function showIntro() {
  hideIntro();
  fillIntro();
  levelIntro.classList.add("active");
  introTimer = window.setTimeout(hideIntro, freeMode ? 9000 : 6500);
}

function startLevel(index: number, free = false) {
  freeMode = free;
  currentLevel = Math.max(0, Math.min(highestUnlocked, index));
  clearTimeout(overlayTimer);
  audio.start();
  audio.setMuted(muted);
  audio.setLevel(LEVELS[currentLevel]);
  scene.startLevel(currentLevel, free, free ? loadGarden(currentLevel) : []);
  updateLevelHeader();
  refreshProgress();
  refreshBreathLabel();
  refreshPulseChip();
  hide(welcome);
  hide(levelComplete);
  hide(journeyComplete);
  hide(pauseScreen);
  hide(gardenMap);
  hud.hidden = false;
  breathButton.hidden = false;
  document.body.classList.add("game-active");
  $("#pause-button").focus();
  showIntro();
  statusLive.textContent = `${LEVELS[currentLevel].name}. ${free ? t.freeIntro : LEVELS[currentLevel].subtitle}`;
}

function handleGameEvent(event: CalmEvent) {
  if (event.type === "capture") {
    audio.chime("capture", model.state.carried);
    statusLive.textContent = t.captureMsg;
  }
  if (event.type === "release") {
    audio.chime("release", event.count);
    statusLive.textContent = t.release(event.count ?? 1);
    if (model.state.free) saveGarden(currentLevel, model.state.blossoms.map(({ x, y }) => ({ x, y })));
  }
  if (event.type === "pulse") {
    audio.chime("pulse");
    statusLive.textContent = t.pulseMsg;
  }
  if (event.type === "deepBreath") {
    audio.chime("deepBreath");
    statusLive.textContent = t.deepBreathMsg;
  }
  if (event.type === "phase") {
    audio.chime("phase");
    updateLevelHeader();
    showPhase(event.count ?? 1);
  }
  if (event.type === "levelComplete") {
    hideIntro();
    audio.chime("complete");
    const nextUnlocked = Math.min(5, currentLevel + 1);
    highestUnlocked = Math.max(highestUnlocked, nextUnlocked);
    writeSetting("hehku-unlocked", String(highestUnlocked));
    overlayTimer = window.setTimeout(() => {
      hud.hidden = true;
      breathButton.hidden = true;
      abilityChip.hidden = true;
      if (currentLevel === LEVELS.length - 1) {
        model.setMode("journeyComplete");
        $("#journey-title").textContent = t.journeyTitle;
        $("#journey-flowers").replaceChildren(...LEVELS.map(flowerPicture));
        show(journeyComplete);
        $("#garden-button").focus();
      } else {
        $("#complete-kicker").textContent = t.completeKicker(LEVELS[currentLevel].realm);
        $("#complete-title").textContent = t.completeTitle(LEVELS[currentLevel].name);
        $("#complete-text").textContent = LEVELS[currentLevel].completion;
        $("#complete-flower").replaceChildren(flowerPicture(LEVELS[currentLevel]));
        show(levelComplete);
        $("#next-button").focus();
      }
      // Long enough to watch the last flowers open.
    }, motionReduced ? 900 : 3400);
  }
}

let breathPointer: number | null = null;

function endBreath() {
  breathPointer = null;
  inputBridge.domBreathing = false;
}

function pauseGame() {
  if (model.state.mode !== "playing") return;
  pausedFrom = model.state.mode;
  model.setMode("paused");
  audio.setPaused(true);
  endBreath();
  hideIntro();
  show(pauseScreen);
  breathButton.hidden = true;
  abilityChip.hidden = true;
  $("#motion-button").setAttribute("aria-pressed", String(motionReduced));
  $("#pause-sound-button").setAttribute("aria-pressed", String(!muted));
  $("#resume-button").focus();
}

function resumeGame() {
  if (model.state.mode !== "paused") return;
  model.setMode(pausedFrom);
  audio.setPaused(false);
  hide(pauseScreen);
  breathButton.hidden = false;
  abilityChip.hidden = model.config.id < 3;
  $("#pause-button").focus();
}

function openMap(free = false) {
  mapFree = free;
  renderLevelMap();
  hide(welcome);
  hide(journeyComplete);
  show(gardenMap);
  document.body.classList.remove("game-active");
  gardenMap.querySelectorAll<HTMLButtonElement>(".level-card")[highestUnlocked]?.focus();
}

function returnToMenu() {
  model.setMode("menu");
  audio.stopAmbience();
  hideIntro();
  endBreath();
  hide(pauseScreen);
  hide(gardenMap);
  hide(levelComplete);
  hide(journeyComplete);
  show(welcome);
  hud.hidden = true;
  breathButton.hidden = true;
  abilityChip.hidden = true;
  document.body.classList.remove("game-active");
  refreshContinueButton();
  beginButton.focus();
}

function refreshContinueButton() {
  continueButton.hidden = highestUnlocked === 0;
  continueButton.textContent = t.continueWith(LEVELS[highestUnlocked].name);
}

function renderLevelMap() {
  const grid = $("#level-grid");
  grid.replaceChildren();
  $("#free-toggle").setAttribute("aria-pressed", String(mapFree));
  $("#free-toggle-text").textContent = mapFree ? t.freeMapOn : t.freeMapOff;
  LEVELS.forEach((level, index) => {
    const button = document.createElement("button");
    button.className = "level-card";
    button.disabled = index > highestUnlocked;
    button.innerHTML = `
      <small>${String(level.id).padStart(2, "0")} · ${index <= highestUnlocked ? t.mapOpen : t.mapDormant}</small>
      <strong>${level.name}</strong>
      <span>${mapFree ? t.freeCard(loadGarden(index).length) : t.mapFlowers(level.goal)}</span>
    `;
    button.style.setProperty("--card-accent", level.palette.glow);
    button.prepend(gardenPicture(level));
    button.addEventListener("click", () => startLevel(index, mapFree));
    grid.append(button);
  });
}

function setMuted(value: boolean) {
  muted = value;
  audio.setMuted(muted);
  writeSetting("hehku-muted", String(muted));
  $("#sound-button").classList.toggle("is-muted", muted);
  $("#sound-button").setAttribute("aria-label", muted ? t.unmuteAria : t.muteAria);
  $("#pause-sound-button").setAttribute("aria-pressed", String(!muted));
}

function setReducedMotion(value: boolean) {
  motionReduced = value;
  inputBridge.reducedMotion = value;
  scene.clearMotionEffects();
  document.body.classList.toggle("reduced-motion", value);
  writeSetting("hehku-reduced-motion", String(value));
  $("#motion-button").setAttribute("aria-pressed", String(value));
}

/** Päivitä kaikki staattiset DOM-tekstit valitulle kielelle. */
function applyStaticTexts() {
  document.documentElement.lang = lang;
  document.title = t.metaTitle;
  document.querySelector('meta[name="description"]')?.setAttribute("content", t.metaDescription);
  $("#game-shell").setAttribute("aria-label", t.shellLabel);

  const q = (id: string) => document.querySelector<HTMLElement>(`[data-i18n="${id}"]`);
  const setText = (id: string, value: string) => {
    const el = q(id);
    if (el) el.textContent = value;
  };
  const setHtml = (id: string, value: string) => {
    const el = q(id);
    if (el) el.innerHTML = value;
  };

  setText("welcome-kicker", t.welcomeKicker);
  setText("welcome-lead", t.welcomeLead);
  setHtml("begin-label", t.beginLabel);
  setText("continue-fallback", t.continueLabel);
  q("ritual")?.setAttribute("aria-label", t.ritualLabel);
  setHtml("step-1", t.step1);
  setHtml("step-2", t.step2);
  setHtml("step-3", t.step3);
  setText("footer-1", t.footer1);
  setText("footer-2", t.footer2);
  setText("footer-3", t.footer3);

  $(".hud__progress")?.setAttribute("aria-label", t.progressLabel);
  const soundButton = $("#sound-button");
  soundButton.setAttribute("aria-label", muted ? t.unmuteAria : t.muteAria);
  soundButton.setAttribute("title", t.soundTitle);
  const pauseButton = $("#pause-button");
  pauseButton.setAttribute("aria-label", t.pauseAria);
  pauseButton.setAttribute("title", t.pauseTitle);
  breathButton.setAttribute("aria-label", model.state.inhaling ? t.breathAriaOut : t.breathAriaIn);
  refreshBreathLabel();

  setText("journey-kicker", t.journeyKicker);
  setText("journey-title", t.journeyTitle);
  setText("journey-text", t.journeyText);
  setText("garden-label", t.gardenButton);
  setText("next-label", t.nextLabel);
  setText("replay-label", t.replayLabel);
  setText("pause-kicker", t.pauseKicker);
  setText("pause-title", t.pauseHeading);
  setText("pause-text", t.pauseText);
  setText("resume-label", t.resumeLabel);
  setText("motion-label", t.motionLabel);
  setText("pause-sound-label", t.soundToggleLabel);
  setText("restart-label", freeMode ? t.freeRestartLabel : t.restartLabel);
  setText("free-label", t.freeLabel);
  setText("menu-label", t.menuLabel);
  setText("safety-note", t.safetyNote);
  setText("map-kicker", t.mapKicker);
  setText("map-title", t.mapTitle);
  setText("map-close-label", t.mapCloseLabel);
  setText("orientation-note-text", t.orientationText);

  document.querySelectorAll<HTMLButtonElement>(".lang-button").forEach((button) => {
    const active = button.dataset.lang === lang;
    button.classList.toggle("active", active);
    button.setAttribute("aria-pressed", String(active));
  });
  $("#language-switcher")?.setAttribute("aria-label", t.langLabel);

  // Päivitä dynaamiset näkymät kesken olevan pelin päälle.
  refreshContinueButton();
  if (document.body.classList.contains("game-active") || model.state.mode === "playing") {
    updateLevelHeader();
    refreshProgress();
    refreshPulseChip();
  }
  if (gardenMap.classList.contains("active")) renderLevelMap();
}

function setLang(next: Lang) {
  if (next === lang) return;
  lang = next;
  t = STRINGS[lang];
  LEVELS = getLevels(lang);
  saveLang(lang);
  // The switcher is only on the welcome screen, so no garden is being played here.
  model.setLang(lang);
  applyStaticTexts();
  statusLive.textContent = t.languageSwitched;
}

beginButton.addEventListener("click", () => startLevel(0));
continueButton.addEventListener("click", () => openMap());
$("#next-button").addEventListener("click", () => startLevel(currentLevel + 1));
$("#replay-button").addEventListener("click", () => startLevel(currentLevel));
$("#garden-button").addEventListener("click", () => openMap());
$("#free-button").addEventListener("click", () => openMap(true));
$("#free-toggle").addEventListener("click", () => {
  mapFree = !mapFree;
  renderLevelMap();
});
$("#pause-button").addEventListener("click", pauseGame);
$("#resume-button").addEventListener("click", resumeGame);
$("#restart-button").addEventListener("click", () => {
  if (freeMode) saveGarden(currentLevel, []);
  startLevel(currentLevel, freeMode);
});
$("#menu-button").addEventListener("click", returnToMenu);
$("#map-close-button").addEventListener("click", returnToMenu);
$("#sound-button").addEventListener("click", () => setMuted(!muted));
$("#pause-sound-button").addEventListener("click", () => setMuted(!muted));
$("#motion-button").addEventListener("click", () => setReducedMotion(!motionReduced));
document.querySelectorAll<HTMLButtonElement>(".lang-button").forEach((button) => {
  button.addEventListener("click", () => {
    const next = button.dataset.lang;
    if (next === "fi" || next === "en") setLang(next);
  });
});

abilityChip.addEventListener("click", () => {
  if (model.state.mode === "playing") inputBridge.pulseRequested = true;
});

breathButton.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || breathPointer !== null) return;
  event.preventDefault();
  breathPointer = event.pointerId;
  inputBridge.domBreathing = true;
  breathButton.setPointerCapture(event.pointerId);
});

for (const eventName of ["pointerup", "pointercancel", "lostpointercapture"] as const) {
  breathButton.addEventListener(eventName, (event) => {
    // Ignore other fingers: only the one holding the button ends the breath.
    if (event.pointerId !== breathPointer) return;
    event.preventDefault();
    endBreath();
  });
}

document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    pauseGame();
    audio.suspend();
  } else {
    audio.resume();
  }
});

const GAME_KEYS = ["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];

window.addEventListener("keydown", (event) => {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  if (GAME_KEYS.includes(event.code) && model.state.mode === "playing") event.preventDefault();
  if (event.code === "KeyF" && !event.repeat && model.state.mode === "playing") scene.toggleFullscreen();
  if (event.code === "KeyE" && model.state.mode === "playing") inputBridge.pulseRequested = true;
  if (!event.repeat && (event.code === "KeyP" || event.code === "Escape")) {
    if (model.state.mode === "playing") pauseGame();
    else if (model.state.mode === "paused") resumeGame();
  }
});

// Some browsers click the focused button on key up, which would pause the game.
window.addEventListener("keyup", (event) => {
  if (event.code === "Space" && model.state.mode === "playing") event.preventDefault();
});

window.render_game_to_text = () => JSON.stringify(model.visibleState());
window.advanceTime = (ms: number) => scene.advanceDeterministic(ms);

refreshColors();
setMuted(muted);
applyStaticTexts();
syncOverlayFocus();

// Keep the game instance reachable in devtools without making it part of saved state.
void phaser;
