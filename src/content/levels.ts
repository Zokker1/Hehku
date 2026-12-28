import type { Lang } from "./i18n";

export type KnotKind = "drift" | "shy" | "orbit" | "echo";

export interface LevelPalette {
  deep: string;
  mid: string;
  glow: string;
  accent: string;
  warm: string;
  mist: string;
}

export interface Phase {
  count: number;
  kinds: KnotKind[];
}

export interface LevelConfig {
  id: number;
  name: string;
  realm: string;
  subtitle: string;
  completion: string;
  /** All flowers of the garden: the sum of its phases. */
  goal: number;
  /** Lights arrive in phases, each with its own mix of threads. */
  phases: Phase[];
  /** How strongly the water or the wind carries the threads along. */
  current: number;
  seed: number;
  unlock: string | null;
  abilityHint: string | null;
  /** Shown when the second and the third phase begin. */
  phaseHints: [string, string];
  palette: LevelPalette;
  frequency: number;
}

interface LevelText {
  name: string;
  realm: string;
  subtitle: string;
  completion: string;
  unlock: string | null;
  abilityHint: string | null;
  phaseHints: [string, string];
}

type LevelBase = Omit<LevelConfig, keyof LevelText | "goal">;

const BASES: LevelBase[] = [
  {
    id: 1,
    phases: [
      { count: 3, kinds: ["drift"] },
      { count: 4, kinds: ["drift"] },
      { count: 5, kinds: ["drift", "drift", "orbit"] },
    ],
    current: 0,
    seed: 2741,
    palette: {
      deep: "#07191c",
      mid: "#123c38",
      glow: "#8ff5c6",
      accent: "#c7ffe3",
      warm: "#ffd69b",
      mist: "#3a8f79",
    },
    frequency: 174,
  },
  {
    id: 2,
    phases: [
      { count: 4, kinds: ["drift", "orbit"] },
      { count: 4, kinds: ["orbit"] },
      { count: 5, kinds: ["drift", "orbit"] },
    ],
    current: 9,
    seed: 4819,
    palette: {
      deep: "#071525",
      mid: "#15395a",
      glow: "#76dce5",
      accent: "#b9fbff",
      warm: "#ffd1a3",
      mist: "#315f8d",
    },
    frequency: 196,
  },
  {
    id: 3,
    phases: [
      { count: 4, kinds: ["drift", "shy"] },
      { count: 5, kinds: ["shy", "drift"] },
      { count: 5, kinds: ["shy", "shy", "orbit"] },
    ],
    current: 0,
    seed: 9107,
    palette: {
      deep: "#101b16",
      mid: "#304532",
      glow: "#b6e879",
      accent: "#e0ffae",
      warm: "#f6c97a",
      mist: "#657b43",
    },
    frequency: 220,
  },
  {
    id: 4,
    phases: [
      { count: 4, kinds: ["shy", "orbit"] },
      { count: 5, kinds: ["orbit", "shy"] },
      { count: 6, kinds: ["shy", "orbit", "drift"] },
    ],
    current: 5,
    seed: 1283,
    palette: {
      deep: "#120f26",
      mid: "#39295f",
      glow: "#bd8cff",
      accent: "#e8ceff",
      warm: "#7ff4d1",
      mist: "#6c4fa2",
    },
    frequency: 233,
  },
  {
    id: 5,
    phases: [
      { count: 5, kinds: ["drift", "echo", "orbit"] },
      { count: 5, kinds: ["echo", "drift"] },
      { count: 6, kinds: ["orbit", "echo", "shy"] },
    ],
    current: 0,
    seed: 7733,
    palette: {
      deep: "#111626",
      mid: "#263c59",
      glow: "#f6d88b",
      accent: "#fff0b3",
      warm: "#9bdcf5",
      mist: "#5b658d",
    },
    frequency: 261.6,
  },
  {
    id: 6,
    phases: [
      { count: 5, kinds: ["drift", "shy", "orbit", "echo"] },
      { count: 6, kinds: ["shy", "echo"] },
      { count: 7, kinds: ["orbit", "echo", "shy", "drift"] },
    ],
    current: 4,
    seed: 6047,
    palette: {
      deep: "#211511",
      mid: "#5b342b",
      glow: "#ffbd79",
      accent: "#ffe0a6",
      warm: "#e88673",
      mist: "#8f5140",
    },
    frequency: 293.7,
  },
];

const TEXTS: Record<Lang, LevelText[]> = {
  fi: [
    {
      name: "Aamukaste",
      realm: "Ensimmäinen puutarha",
      subtitle: "Opettele vetämään levottomat säikeet lähellesi ja päästämään irti.",
      completion: "Pienikin hellittäminen voi saada kokonaisen aamun avautumaan.",
      unlock: "Hengityskehä",
      abilityHint: null,
      phaseHints: [
        "Hengitä pitkään. Mitä syvempi hengitys, sitä kauemmas se kantaa.",
        "Renkaalliset säikeet kiertävät sinua. Odota, että ne kaartavat luoksesi.",
      ],
    },
    {
      name: "Syvä vesi",
      realm: "Toinen puutarha",
      subtitle: "Virtaukset liikuttavat ajatuksia, mutta hengityksesi liikkuu niiden mukana.",
      completion: "Syvyys ei vaatinut sinua kiirehtimään. Se vain kantoi.",
      unlock: "Leveämpi hengityskehä",
      abilityHint: null,
      phaseHints: [
        "Virtaus voimistuu. Anna sen tuoda valot sinulle.",
        "Koko vesi liikkuu nyt. Kellu mukana.",
      ],
    },
    {
      name: "Sammalholvi",
      realm: "Kolmas puutarha",
      subtitle: "Kun pysähdyt hetkeksi, puutarha tulee itse lähemmäs.",
      completion: "Paikallaan olo ei ollut pysähtymistä. Se oli kuuntelemista.",
      unlock: "Tyyneyspulssi",
      abilityHint: "E · tyyneyspulssi",
      phaseHints: [
        "Pysähdy hetkeksi, niin säikeet uskaltavat lähemmäs.",
        "Ujot säikeet rauhoittuvat, kun lähestyt sisään hengittäen.",
      ],
    },
    {
      name: "Revontuliverho",
      realm: "Neljäs puutarha",
      subtitle: "Ujot valot vetäytyvät, jos niitä kiirehtii. Lähesty pehmeästi.",
      completion: "Taivas taipui, koska et yrittänyt pitää siitä kiinni.",
      unlock: "Lempeä lähestyminen",
      abilityHint: "E · tyyneyspulssi",
      phaseHints: [
        "Tuuli herää. Pitkä uloshengitys tyynnyttää sen, mikä on lähellä.",
        "Viimeiset valot piileskelevät revontulten alla.",
      ],
    },
    {
      name: "Tähtiniitty",
      realm: "Viides puutarha",
      subtitle: "Säikeet muistavat toisensa. Yksi rauhoittunut valo kutsuu seuraavaa.",
      completion: "Yksikään valo ei ollut yksin. Jokainen vastasi toisen hehkuun.",
      unlock: "Resonanssiketju",
      abilityHint: "E · resonanssipulssi",
      phaseHints: [
        "Kaikuva säie kutsuu kaikki naapurinsa. Aloita siitä.",
        "Seuraa viivoja: ne näyttävät, kuka vastaa kenellekin.",
      ],
    },
    {
      name: "Sisäinen aurinko",
      realm: "Kuudes puutarha",
      subtitle: "Kaikki oppimasi hengittää yhdessä. Anna puutarhan löytää oma rytminsä.",
      completion: "Valo ei tullut ulkopuolelta. Se odotti, että tekisit sille tilaa.",
      unlock: "Koko puutarha",
      abilityHint: "E · valopulssi",
      phaseHints: [
        "Ujot ja kaikuvat kulkevat yhdessä. Rauhoita ensin kaiku.",
        "Kaikki valot ovat nyt täällä. Ota aikasi.",
      ],
    },
  ],
  en: [
    {
      name: "Morning Dew",
      realm: "First garden",
      subtitle: "Learn to draw restless threads close to you and let go.",
      completion: "Even a small letting go can open an entire morning.",
      unlock: "Breath ring",
      abilityHint: null,
      phaseHints: [
        "Breathe slowly. The deeper the breath, the further it reaches.",
        "Ringed threads circle around you. Wait for them to curve your way.",
      ],
    },
    {
      name: "Deep Water",
      realm: "Second garden",
      subtitle: "Currents move thoughts, but your breath moves with them.",
      completion: "The depth never asked you to hurry. It simply carried you.",
      unlock: "Wider breath ring",
      abilityHint: null,
      phaseHints: [
        "The current grows stronger. Let it bring the lights to you.",
        "All the water is moving now. Float along.",
      ],
    },
    {
      name: "Moss Vault",
      realm: "Third garden",
      subtitle: "When you pause for a moment, the garden itself draws closer.",
      completion: "Stillness was not stopping. It was listening.",
      unlock: "Calm pulse",
      abilityHint: "E · calm pulse",
      phaseHints: [
        "Stay still for a moment and the threads will dare to come closer.",
        "Shy threads stay calm when you approach on an inward breath.",
      ],
    },
    {
      name: "Aurora Veil",
      realm: "Fourth garden",
      subtitle: "Shy lights retreat if they are rushed. Approach softly.",
      completion: "The sky bent toward you because you did not try to hold it.",
      unlock: "Gentle approach",
      abilityHint: "E · calm pulse",
      phaseHints: [
        "The wind wakes. A long breath out calms whatever is near.",
        "The last lights are hiding beneath the aurora.",
      ],
    },
    {
      name: "Star Meadow",
      realm: "Fifth garden",
      subtitle: "The threads remember one another. One calmed light calls the next.",
      completion: "No light was alone. Each answered another's glow.",
      unlock: "Resonance chain",
      abilityHint: "E · resonance pulse",
      phaseHints: [
        "An echo thread calls all its neighbours. Begin with it.",
        "Follow the lines: they show who will answer whom.",
      ],
    },
    {
      name: "Inner Sun",
      realm: "Sixth garden",
      subtitle: "Everything you have learned breathes together. Let the garden find its own rhythm.",
      completion: "The light never came from outside. It waited for you to make room for it.",
      unlock: "The whole garden",
      abilityHint: "E · light pulse",
      phaseHints: [
        "The shy and the echoing travel together. Calm the echo first.",
        "All the lights are here now. Take your time.",
      ],
    },
  ],
};

export function getLevels(lang: Lang): LevelConfig[] {
  const texts = TEXTS[lang] ?? TEXTS.en;
  return BASES.map((base, index) => ({
    ...base,
    ...texts[index],
    goal: base.phases.reduce((sum, phase) => sum + phase.count, 0),
  }));
}
