# Pearldeep Ruins

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/naipi11/maze-game/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/naipi11/maze-game/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

A deep-sea coral maze. You are a brass-helmet diver in drowned ruins:
three pearls sleep in the reef's dead ends, and the Golden Gate — the
only way out — stays sealed until all three are in your pouch. Every
wrong turn costs steps and seconds, and the finish tablet grades your
route against the shortest possible dive.

## How to play

- **Swim** with WASD or the arrow keys (hold to keep going), click any
  cell to swim there along the shortest route, or swipe on touch.
- **Gather 3 pearls** to break the gate's seal, then swim out through
  the Golden Gate. Bumping the sealed gate tells you how many pearls
  are still missing.
- **The reef map fills in as you swim** — bright where you have been,
  dark where you have not. Your lamp only lights the water around you;
  find the **lantern** to widen it.
- The **compass** needle points at the nearest pearl, then at the gate.
- The clock starts on your first stroke. Time, steps and pearls are on
  the HUD; the finish shows your grade (S/A/B/C), the shortest-route
  step count, and your best time on that depth (kept in localStorage).

## Depths and seeds

Three reefs: **Shallows** 15×11, **Coral Reef** 21×15, **The Abyss**
29×21 — switch with `1` / `2` / `3` or the panel buttons. `N` deals a
fresh reef, `R` dives the same reef again, `M` toggles sound. Mazes are
generated from a seed, so `?seed=42` always rebuilds the same reef and
`?difficulty=abyss&seed=42` shares an exact dive.

## Run it

Static files, no build step, no network: open `game/index.html` in a
desktop browser, or serve it:

```sh
node serve.ts        # http://localhost:8080
```

All art is drawn in code on a canvas and all sound is synthesised with
WebAudio — there are no image, font or audio files to load.

## Layout

- `game/src/maze-gen.js` — seeded maze generation, pearl planting, route maths
- `game/src/state.js` — dive rules: steps, pearls, the sealed gate, rating
- `game/src/render.js` — every pixel: coral walls, golden gate, diver, map, HUD
- `game/src/input.js` — keyboard, mouse and touch intents
- `game/src/audio.js` — synthesised swim, chime, gate and fanfare sounds
- `game/src/shots.js` — deterministic screenshot scenes (`?shot=cover` etc.)
- `game/src/main.js` — frame loop, swim animation, click-to-swim
- `main.ts` — hand-in: copies `game/` + `screenshots/` out and writes the dossier

MIT licensed; see `LICENSE`.
