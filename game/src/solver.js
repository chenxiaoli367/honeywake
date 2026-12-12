// The optimal-route solver: hints, the Sprint ghost and the S/A/B rating all
// read from here, so they can never disagree about what "best" means.
//
// Method: BFS from each key point (bee, each unvisited flower, the hive)
// gives exact pairwise distances; a subset DP over the flowers then finds
// the cheapest visiting order. With at most five flowers that is 5 * 32 DP
// states over a handful of BFS sweeps, instead of a BFS over the full
// (cell x pollen-mask) state space. tools/bench.mjs measures both.

import { bfs, pathFrom } from './maze.js';

/**
 * Cheapest route from `from` that visits every cell in `targets` (flowers
 * still holding pollen) and ends at `exit`. Returns {steps, path} where
 * path lists cells from `from` to `exit` inclusive, ring hops included.
 */
export function optimalRoute(maze, from, targets, exit = maze.exit) {
  const keys = [from, ...targets, exit];
  const sweeps = keys.map((k) => bfs(maze, k));
  const n = targets.length;
  const dist = (a, b) => sweeps[a].dist[keys[b]];

  if (n === 0) {
    const path = pathFrom(sweeps[0].parent, from, exit);
    return { steps: path.length - 1, path, order: [] };
  }

  // dp[mask][last] = cheapest cost starting at `from`, having visited the
  // flowers in `mask`, ending on flower `last` (0-based within targets).
  const size = 1 << n;
  const dp = new Float64Array(size * n).fill(Infinity);
  const prev = new Int32Array(size * n).fill(-1);
  for (let i = 0; i < n; i++) dp[(1 << i) * n + i] = dist(0, i + 1);
  for (let mask = 1; mask < size; mask++) {
    for (let last = 0; last < n; last++) {
      if (!(mask & (1 << last))) continue;
      const base = dp[mask * n + last];
      if (!Number.isFinite(base)) continue;
      for (let next = 0; next < n; next++) {
        if (mask & (1 << next)) continue;
        const slot = (mask | (1 << next)) * n + next;
        const cost = base + dist(last + 1, next + 1);
        if (cost < dp[slot]) { dp[slot] = cost; prev[slot] = last; }
      }
    }
  }
  const full = size - 1;
  let endLast = 0, best = Infinity;
  for (let last = 0; last < n; last++) {
    const cost = dp[full * n + last] + dist(last + 1, n + 1);
    if (cost < best) { best = cost; endLast = last; }
  }
  const order = [];
  for (let mask = full, last = endLast; last !== -1;) {
    order.push(last);
    const p = prev[mask * n + last];
    mask &= ~(1 << last);
    last = p;
  }
  order.reverse();

  // Stitch the legs together, dropping the duplicated joint cells.
  const stops = [0, ...order.map((i) => i + 1), n + 1];
  const path = [];
  for (let s = 0; s + 1 < stops.length; s++) {
    const leg = pathFrom(sweeps[stops[s]].parent, keys[stops[s]], keys[stops[s + 1]]);
    path.push(...(s === 0 ? leg : leg.slice(1)));
  }
  return { steps: path.length - 1, path, order: order.map((i) => targets[i]) };
}

/** The next `count` cells of the optimal route, for a hint. */
export function hintCells(maze, from, targets, count) {
  return optimalRoute(maze, from, targets).path.slice(1, count + 1);
}
