# Honeywake


![Honeywake — the god-garden above the clouds](poster.jpg)

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/chenxiaoli367/honeywake/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/chenxiaoli367/honeywake/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A moonlit hedge maze: guide the bee through six gardens, five moonlit and one at dawn, gather every
glowing daisy's pollen, fetch the moon key to open the vine gate sealing
one daisy, dodge the warden wasps patrolling their beats, follow your
golden thread, and fly home to the hive marked EXIT before moonset. Race
a ghost bee along the perfect route in Sprint, explore through soft mist,
or take the shared Daily maze. Every run is timed and counted, your flight
map fills as you explore, and your honey efficiency earns an S, A, B or C.

![Honeywake cover](screenshots/1-cover.jpg)

| Highlight | Detail |
|---|---|
| Gardens × modes | 6 seeded gardens (13×9 → 25×17, night into dawn) × Journey / Sprint ghost race / Mist / Daily / 25-level Campaign |
| Mechanisms | moon key + vine gate, warden wasps, jump rings, hints, nectar combos, S/A/B/C rating |
| Camera | isometric 3D renderer (T toggles top-down), follow-camera close-up (V), EXIT arrow + filling flight map |
| Solver | key-point BFS + subset DP, exact with gate; 2.9×–12.1× vs full-state BFS (`tools/bench.mjs`) |
| Tests | 15 dependency-free property tests, oracle-checked (`INVARIANTS.md`) |
| Rendering | supersampled static layer, glow sprites, no per-frame `shadowBlur`, no assets, no network |

## Play

Open `game/index.html` in desktop Chrome — no build step, no network — or:

```sh
node serve.ts   # then open http://localhost:8080
```

| Input | Action |
|---|---|
| Arrows / WASD (hold to keep flying) | Move |
| Click a corridor / swipe / long-press | Fly there along the shortest path |
| SPACE on a violet ring | Jump to its partner ring (1 step) |
| H | Hint: next 7 steps of the optimal route (3 per run) |
| P / Esc | Pause · R restart · M mute |
| G | Garden & mode select (six gardens, five modes, campaign path, live previews) |
| V | Follow-camera close-up / full map |
| T | Isometric 3D view / top-down view |
| 1–4 | Journey / Sprint / Mist / Daily |
| C | Copy a seed link to this exact garden |

## The gardens and modes

Six gardens grow wider as the night deepens, then break into dawn —
Dewdrop Lane 13×9, Clover Bend 16×11, Violet Hollow 19×13, Ember Grove
22×15, Midnight Vale 25×17, Dawnbreak Meadow 24×16 — each with its own
palette and signature plant. Journey strings them together; Campaign is
25 seeded levels that grow and cycle the palettes, ending at dawn; Sprint races a translucent ghost bee flying
the optimal route; Mist hides the garden beyond your glow while explored
corridors linger; Daily derives the seed from the UTC date so everyone
shares one maze. A vine gate seals one daisy in every garden; the moon key
that opens it lies elsewhere, and the optimal route always fetches it
first. Warden wasps patrol straight corridors one cell per bee step —
meet one and you are stung back along your thread, dropping a nectar.
Starlight nectar is optional, with a combo chime. Mazes
are seeded and reproducible: `?seed=honey-2026&mode=mist&garden=2` replays
an exact garden, and best results persist per garden, mode and seed.

## How it is built

Plain static files under `game/`, one clear job per module, no library:

- `game/src/config.js` — gardens, modes and rules as data tables
- `game/src/rng.js` — seeded PRNG; a seed string is the whole maze
- `game/src/maze.js` — hedge generation, braiding, distance-aware placement
- `game/src/solver.js` — optimal route: key-point BFS distances + subset DP
- `game/src/state.js` — the run state machine (steps, pollen, timer, rating)
- `game/src/art.js` — night-garden rendering, static layer + glow sprites
- `game/src/hud.js` — flight panel, flight map, garden/mode select, overlays
- `game/src/audio.js` — synthesized pentatonic chimes, no audio files
- `game/src/input.js` — keyboard, mouse and touch as intents
- `game/src/main.js` — loop, click-to-fly, screenshot scenes (`?shot=`)

The solver replaces a BFS over the full (cell × pollen-mask × key) state
space with BFS from each key point plus a subset DP over the targets;
legs before the key use gate-shut distances, legs after it gate-open
ones, so the optimum is exact with the gate in play. Measured with
`node tools/bench.mjs` (40 mazes per garden, same optimum every time):
2.9×–12.1× faster, the largest garden solving in ~0.75 ms. Wardens are
an execution hazard, not a routing one: they never change the optimal
step count. Rendering
pre-renders hedges and sky to an offscreen layer and glows to sprites, so a
frame is one `drawImage` plus the living things — no per-frame `shadowBlur`.

## Tests

```sh
node --test tests/honeywake.test.mjs   # 15 property tests, no dependencies
node tools/bench.mjs                   # solver benchmark vs full-state BFS
```

Properties cover connectivity, placement disjointness, solver optimality
against an independent full-state oracle (key and gate included),
optimal-route replay winning in exactly the optimal steps, pollen
monotonicity, the locked hive and vine gate, key reachable gate-shut
while the gated daisy is not, warden beats staying in corridors, ring-hop
cost, hint prefixes, pause-frozen timing and seed determinism — over
hundreds of seeds per garden. Every bug found tonight carries a regression
test with its repro seed. `INVARIANTS.md` separates what is proved from
what is searched for counterexamples.

## Hand-in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

copies `game/` and `screenshots/` to `out/` and writes `out/dossier.json`
with the kit's `buildDossier` (`vendor/makefun-game.ts`, unchanged).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
