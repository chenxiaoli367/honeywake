# Honeywake invariants: proved vs searched

Two kinds of claim guard this game. Some hold by construction and proof;
the rest are hunted for counterexamples over hundreds of seeds per garden
by `tests/honeywake.test.mjs`. Every bug found while building carries a
regression property test with its repro seed.

## Proved (by construction / argument)

- **Solver optimality.** BFS distances between key points (bee, each
  unvisited flower, hive) are exact shortest paths in an unweighted graph.
  Any route visiting all flowers is a permutation of them; the subset DP
  minimises over every permutation, so its cost is the true optimum. The
  hive is a BFS terminal (routes end there, never pass through), matching
  the locked-hive rule.
- **Pollen monotonicity.** The pollen mask only ever gains bits
  (`mask |= 1 << i` in one place), so gathered pollen can never be lost.
- **Step accounting.** `steps` increments in exactly two places: a legal
  `step()` through an open passage, and `jump()` at the ring cost of 1.
  Walls and the locked hive return before either increment.
- **Timer.** Elapsed time is `now - startedAt - pausedMs`, with the pause
  interval added on resume; while paused the open interval cancels the
  advance of `now`, so the displayed clock is frozen.
- **Determinism.** All randomness flows from `makeRng(seed)`; the same seed
  string rebuilds the same walls, flowers, nectar and rings.

## Searched (counterexample hunting over seeds)

- Every garden is connected, and stays connected without passing through
  the hive; start ≠ exit; flowers, nectar and rings are disjoint and never
  on the start or exit. (240 seeds × 5 gardens)
- The DP optimum equals an independent full-state (cell × pollen-mask ×
  key) BFS oracle, gate included. (60 seeds × 5 gardens)
- The moon key is always reachable with the vine gate shut, and the gated
  daisy is reachable only once it opens. (240 seeds × 5 gardens)
- Warden beats are straight open corridors, never covering start or hive;
  a sting knocks the bee back onto her own thread. (60 seeds × 5)
- Replaying the optimal route through the real `step`/`jump` rules wins in
  exactly the optimal number of steps and earns an S. (80 seeds × 5)
- Random wandering never shrinks the pollen mask, and `steps` always
  equals the count of legal moves made.
- Hints are exactly the next 7 cells of the optimal route, three per run.
- Rating bands are monotone in honey efficiency.

## Regressions kept

- `dewdrop seed-39` — the optimum once routed through the locked hive.
  Generation now rejects gardens that disconnect without the hive, and BFS
  treats the hive as a terminal.
- `ember seed-45` — the two jump rings landed in adjacent cells, so route
  replay mistook a ring hop for a step into a wall. Hop detection now
  checks ring partnership plus the absence of an open passage.
- Gate DP, first run — unreachable legs priced at BFS distance -1 made the
  DP prefer impossible routes through the shut gate. Unreachable is now
  Infinity, and the oracle test covers it.
