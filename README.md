# HEHKU — Garden of Silence

A calm browser game: gather restless threads of light by holding the breath button and release them as flowers. No time pressure, no failure, and no wrong way to play.

![HEHKU welcome screen](docs/images/welcome.jpg)

## ✨ Features

- **6 progressive gardens** — from Morning Dew to Inner Sun, each with its own landscape, flower species, and mechanics
- **Bilingual UI (EN / FI)** — defaults to English, with a language switcher on the welcome screen (preference saved locally)
- **Three phases in every garden** — lights arrive gradually as the garden awakens from dusk, flower by flower
- **Free moment** — no goal: follow the breathing ring (4 s in, 6 s out) and grow your own garden, saved automatically
- **Breathing mechanic** — hold to inhale and draw threads of light closer, release to plant flowers. A deeper breath reaches further and calms nearby threads
- **Unique soundscape for every garden** — birds, bubbles, dripping water, wind, crickets, and crackling embers
- **Distinct light threads** — shy threads retreat if rushed, orbiting threads move in arcs, and echo threads call others to them
- **Calm pulse** (gardens 3+) — soothe nearby threads with the `E` key or the pulse button
- **Fullscreen** — press `F` while playing
- **100% procedural** — landscapes, flowers, light threads, and Web Audio soundscapes are all generated in code with zero external assets
- **Accessibility features** — keyboard controls, ARIA live announcements, focus-trapped dialogs, and a calmer motion setting that stops decorative animations and removes particle and ring effects while keeping gameplay movement intact (no full accessibility audit has been performed)
- **Local storage** — unlocked and custom gardens, language, audio, and motion preferences are stored only in `localStorage`; if storage is blocked, the game still runs and keeps settings for the current session

## 🌸 Gardens

| ![Morning Dew](docs/images/morning-dew.jpg)<br>**Morning Dew** | ![Deep Water](docs/images/deep-water.jpg)<br>**Deep Water** |
| :---: | :---: |
| ![Moss Vault](docs/images/moss-vault.jpg)<br>**Moss Vault** | ![Aurora Veil](docs/images/aurora-veil.jpg)<br>**Aurora Veil** |
| ![Star Meadow](docs/images/star-meadow.jpg)<br>**Star Meadow** | ![Inner Sun](docs/images/inner-sun.jpg)<br>**Inner Sun** |

## 🚀 Getting Started

Requires **Node.js 20.19+ or 22.12+** (a supported LTS release is recommended).

On Windows, double-click **`start-dev.bat`** — it installs dependencies if needed, starts the dev server, and opens the game in your browser. No command line required.

Or run manually:

```bash
npm ci
npm run dev      # → http://localhost:5173
```

Other commands:

```bash
npm run build    # type-check + production build → dist/
npm run preview  # serve the production build locally
```

Or double-click **`start-preview.bat`** to build and preview the production bundle.
