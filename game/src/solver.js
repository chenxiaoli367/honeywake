// The optimal-route solver: hints, the Sprint ghost and the S/A/B rating all
// read from here, so they can never disagree about what "best" means.
//
// Method: BFS from each key point (bee, each unvisited flower, the moon
// key, the hive) gives exact pairwise distances; a subset DP over the
// targets then finds the cheapest visiting order. The vine gate adds one
// twist: legs travelled before the key is held use gate-shut distances,
// legs after it use gate-open distances, so the optimum always fetches
// the key before the gated daisy. With at most six targets that is
// 6 * 64 DP states over a handful of BFS sweeps, instead of a BFS over
// the full (cell x pollen-mask x key) state space. tools/bench.mjs
// measures both. Warden wasps are an execution hazard, not a routing
// one: they never change the optimal step count, only punish loitering.

import { bfs, pathFrom } from './maze.js';

/**
 * Cheapest route from `from` that visits every cell in `targets` (flowers
 * still holding pollen, plus the moon key while it is unheld) and ends at
 * `exit`. `gateOpen` says the bee already holds the key. Returns
 * {steps, path} where path lists cells from `from` to `exit` inclusive,
 * ring hops included.
 */
export function optimalRoute(maze, from, targets, exit = maze.exit, gateOpen = false) {
  const keys = [from, ...targets, exit];
  const keyIndex = targets.indexOf(maze.key); // -1 when held or no gate
  const shut = gateOpen || maze.gate < 0
    ? null
    : keys.map((k) => bfs(maze, k, maze.exit, maze.gate));
  const open = keys.map((k) => bfs(maze, k));
  const n = targets.length;
  // Distance of a leg travelled having visited `mask` of the targets:
  // gate-shut until the key itself is in the mask.
  const sweepsFor = (mask) =>
    shut && !(keyIndex >= 0 && (mask & (1 << keyIndex))) ? shut : open;
  const dist = (mask, a, b) => {
    const d = sweepsFor(mask)[a].dist[keys[b]];
    return d < 0 ? Infinity : d; // unreachable is never a bargain
  };

  if (n === 0) {
    const path = pathFrom(open[0].parent, from, exit);
    return { steps: path.length - 1, path, order: [] };
  }

  // dp[mask][last] = cheapest cost starting at `from`, having visited the
  // targets in `mask`, ending on target `last` (0-based within targets).
  const size = 1 << n;
  const dp = new Float64Array(size * n).fill(Infinity);
  const prev = new Int32Array(size * n).fill(-1);
  for (let i = 0; i < n; i++) dp[(1 << i) * n + i] = dist(0, 0, i + 1);
  for (let mask = 1; mask < size; mask++) {
    for (let last = 0; last < n; last++) {
      if (!(mask & (1 << last))) continue;
      const base = dp[mask * n + last];
      if (!Number.isFinite(base)) continue;
      for (let next = 0; next < n; next++) {
        if (mask & (1 << next)) continue;
        const slot = (mask | (1 << next)) * n + next;
        const cost = base + dist(mask, last + 1, next + 1);
        if (cost < dp[slot]) { dp[slot] = cost; prev[slot] = last; }
      }
    }
  }
  const full = size - 1;
  let endLast = 0, best = Infinity;
  for (let last = 0; last < n; last++) {
    const cost = dp[full * n + last] + dist(full, last + 1, n + 1);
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

  // Stitch the legs together, dropping the duplicated joint cells. Each
  // leg is rebuilt from the sweep that priced it (shut or open).
  const stops = [0, ...order.map((i) => i + 1), n + 1];
  const path = [];
  let mask = 0;
  for (let s = 0; s + 1 < stops.length; s++) {
    const leg = pathFrom(sweepsFor(mask)[stops[s]].parent,
      keys[stops[s]], keys[stops[s + 1]]);
    path.push(...(s === 0 ? leg : leg.slice(1)));
    if (s < order.length) mask |= 1 << order[s];
  }
  return { steps: path.length - 1, path, order: order.map((i) => targets[i]) };
}

/** The next `count` cells of the optimal route, for a hint. */
export function hintCells(maze, from, targets, count, gateOpen = false) {
  return optimalRoute(maze, from, targets, maze.exit, gateOpen)
    .path.slice(1, count + 1);
}
