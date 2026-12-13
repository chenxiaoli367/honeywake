// Solver benchmark: key-point distances + subset DP (what the game runs)
// against a BFS over the full (cell x pollen-mask x key) state space (the obvious
// approach). Run: node tools/bench.mjs

import { GARDENS } from '../game/src/config.js';
import { buildMaze, openNeighbours } from '../game/src/maze.js';
import { optimalRoute } from '../game/src/solver.js';

function fullStateBfs(maze) {
  const n = maze.flowers.length;
  const flowerAt = new Map(maze.flowers.map((c, i) => [c, i]));
  const full = (1 << n) - 1;
  const seen = new Set([maze.start * 128 + (maze.key < 0 ? 1 : 0)]);
  let frontier = [[maze.start, 0, maze.key < 0]];
  for (let steps = 0; frontier.length; steps++) {
    const next = [];
    for (const [cell, mask, hasKey] of frontier) {
      if (cell === maze.exit && mask === full) return steps;
      const moves = openNeighbours(maze, cell).map((m) => m.to);
      const partner = maze.ringPartner.get(cell);
      if (partner !== undefined) moves.push(partner);
      for (const to of moves) {
        if (to === maze.exit && mask !== full) continue;
        if (to === maze.gate && !hasKey) continue;
        let m2 = mask;
        if (flowerAt.has(to)) m2 |= 1 << flowerAt.get(to);
        const k2 = hasKey || to === maze.key;
        const key = to * 128 + m2 * 2 + (k2 ? 1 : 0);
        if (!seen.has(key)) { seen.add(key); next.push([to, m2, k2]); }
      }
    }
    frontier = next;
  }
  return Infinity;
}

for (const garden of GARDENS) {
  const mazes = Array.from({ length: 40 }, (_, i) => buildMaze(garden, 'bench-' + i));
  const time = (fn) => {
    const t0 = performance.now();
    let total = 0;
    for (const maze of mazes) total += fn(maze);
    return { ms: performance.now() - t0, total };
  };
  const fast = time((m) => optimalRoute(m, m.start, m.key >= 0 ? [...m.flowers, m.key] : m.flowers).steps);
  const slow = time(fullStateBfs);
  console.log(
    garden.name.padEnd(16),
    `${garden.cols}x${garden.rows}`,
    'flowers', garden.flowers,
    '| DP', fast.ms.toFixed(1) + 'ms',
    '| full-state BFS', slow.ms.toFixed(1) + 'ms',
    '| speedup', (slow.ms / fast.ms).toFixed(1) + 'x',
    '| same optimum:', fast.total === slow.total,
  );
}
