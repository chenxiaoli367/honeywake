// Maze generation: a moonlit hedge maze with flowers, nectar and jump rings.
//
// Cells carry a wall bitmask (N=1, E=2, S=4, W=8). A recursive backtracker
// carves a perfect maze, then braiding knocks out a few extra walls so there
// are loops to choose between and a wrong turn is a detour, not a dead end
// with only one way back. Placement is distance-aware: flowers sit far from
// the start and spread from each other, so the optimal route is a real tour.

import { makeRng } from './rng.js';

export const DIRS = [
  { dx: 0, dy: -1, wall: 1, opposite: 4, name: 'up' },
  { dx: 1, dy: 0, wall: 2, opposite: 8, name: 'right' },
  { dx: 0, dy: 1, wall: 4, opposite: 1, name: 'down' },
  { dx: -1, dy: 0, wall: 8, opposite: 2, name: 'left' },
];

export const cellIndex = (maze, x, y) => y * maze.cols + x;
export const cellXY = (maze, i) => ({ x: i % maze.cols, y: Math.floor(i / maze.cols) });

/** Open neighbours of a cell: [{to, dir}] through carved passages only. */
export function openNeighbours(maze, i) {
  const { x, y } = cellXY(maze, i);
  const out = [];
  for (const dir of DIRS) {
    if (maze.walls[i] & dir.wall) continue;
    const nx = x + dir.dx, ny = y + dir.dy;
    if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
    out.push({ to: cellIndex(maze, nx, ny), dir });
  }
  return out;
}

/**
 * Breadth-first distances and parents from one cell (-1 = unreachable).
 * The hive exit is a terminal: routes may end there but never pass through,
 * because the hive stays shut until every flower is gathered. Generation
 * guarantees the rest of the garden is connected without it (see below).
 */
export function bfs(maze, from, terminal = maze.exit, blocked = -1) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const parent = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [from];
  dist[from] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === terminal && cur !== from) continue; // end here, never through
    for (const { to } of openNeighbours(maze, cur)) {
      if (dist[to] !== -1 || to === blocked) continue;
      dist[to] = dist[cur] + 1;
      parent[to] = cur;
      queue.push(to);
    }
    // A jump ring is a one-step edge to its partner ring.
    const partner = maze.ringPartner.get(cur);
    if (partner !== undefined && dist[partner] === -1 && partner !== blocked) {
      dist[partner] = dist[cur] + 1;
      parent[partner] = cur;
      queue.push(partner);
    }
  }
  return { dist, parent };
}

/** Rebuild the cell path a bfs parent chain describes, start first. */
export function pathFrom(parent, from, to) {
  if (to !== from && parent[to] === -1) return null;
  const path = [];
  for (let cur = to; cur !== -1; cur = parent[cur]) {
    path.push(cur);
    if (cur === from) break;
  }
  return path.reverse();
}

/**
 * Build one garden. `garden` is a row of GARDENS; `seed` makes it exact.
 * Start is bottom-left, the hive exit top-right, as the panel map shows.
 * A garden is accepted only if every cell stays reachable without passing
 * through the hive (it is shut until the pollen is gathered); otherwise a
 * derived sub-seed is tried, deterministically. Regression: dewdrop
 * seed-39 once routed the optimum through the locked hive.
 */
export function buildMaze(garden, seed) {
  for (let attempt = 0; ; attempt++) {
    const maze = buildOnce(garden, attempt === 0 ? seed : seed + '#' + attempt);
    maze.seed = seed;
    const { dist } = bfs(maze, maze.start);
    if (dist.every((d) => d >= 0)) return maze;
  }
}

function buildOnce(garden, seed) {
  const rng = makeRng(seed + ':' + garden.id);
  const { cols, rows } = garden;
  const walls = new Uint8Array(cols * rows).fill(15);
  const maze = {
    garden, seed, cols, rows, walls,
    start: cellIndex({ cols }, 0, rows - 1),
    exit: cellIndex({ cols }, cols - 1, 0),
    flowers: [], nectar: [], rings: [], ringPartner: new Map(),
    key: -1, gate: -1, gatedFlower: -1, wardens: [],
  };

  // Recursive backtracker, iterative so big gardens cannot overflow a stack.
  const seen = new Uint8Array(cols * rows);
  const stack = [maze.start];
  seen[maze.start] = 1;
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const { x, y } = cellXY(maze, cur);
    const options = DIRS.filter((d) => {
      const nx = x + d.dx, ny = y + d.dy;
      return nx >= 0 && ny >= 0 && nx < cols && ny < rows && !seen[cellIndex(maze, nx, ny)];
    });
    if (!options.length) { stack.pop(); continue; }
    const dir = rng.pick(options);
    const to = cellIndex(maze, x + dir.dx, y + dir.dy);
    walls[cur] &= ~dir.wall;
    walls[to] &= ~dir.opposite;
    seen[to] = 1;
    stack.push(to);
  }

  // Braid: open a share of remaining interior walls to create loops.
  const braidWalls = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    const i = cellIndex(maze, x, y);
    if (x + 1 < cols && (walls[i] & 2)) braidWalls.push([i, cellIndex(maze, x + 1, y), 2, 8]);
    if (y + 1 < rows && (walls[i] & 4)) braidWalls.push([i, cellIndex(maze, x, y + 1), 4, 1]);
  }
  const toOpen = Math.floor(braidWalls.length * garden.braid);
  for (const [a, b, wa, wb] of rng.shuffled(braidWalls).slice(0, toOpen)) {
    walls[a] &= ~wa;
    walls[b] &= ~wb;
  }

  // Flowers: greedy farthest-point sampling over BFS distance from the start,
  // so each daisy pulls the tour into a different corner of the garden.
  const fromStart = bfs(maze, maze.start).dist;
  const taken = new Set([maze.start, maze.exit]);
  const spread = (count, minFromStart) => {
    const chosen = [];
    const anchors = [maze.start, maze.exit];
    while (chosen.length < count) {
      let best = -1, bestScore = -1;
      for (let i = 0; i < cols * rows; i++) {
        if (taken.has(i) || fromStart[i] < minFromStart) continue;
        let nearest = Infinity;
        for (const a of anchors) {
          const d = bfsCache(maze, a).dist[i];
          if (d < nearest) nearest = d;
        }
        const score = nearest + rng.next() * 2;
        if (score > bestScore) { bestScore = score; best = i; }
      }
      if (best === -1) break;
      chosen.push(best);
      taken.add(best);
      anchors.push(best);
    }
    return chosen;
  };
  maze.flowers = spread(garden.flowers, Math.floor((cols + rows) / 3));
  maze.nectar = spread(garden.nectar, 3);

  // One pair of violet jump rings, far apart: a shortcut worth planning for.
  const ringCells = spread(2, Math.floor((cols + rows) / 2));
  if (ringCells.length === 2) {
    maze.rings = ringCells;
    maze.ringPartner.set(ringCells[0], ringCells[1]);
    maze.ringPartner.set(ringCells[1], ringCells[0]);
  }

  // A vine gate seals one dead-end daisy; the moon key lies elsewhere.
  // The key must be reachable with the gate shut, or there is no gate.
  const deadEnds = [];
  for (let i = 0; i < cols * rows; i++) {
    if (taken.has(i)) continue;
    const open = openNeighbours(maze, i);
    if (open.length === 1 && !taken.has(open[0].to)) deadEnds.push([i, open[0].to]);
  }
  for (const [dead, gate] of rng.shuffled(deadEnds)) {
    const keyCells = spread(1, Math.floor((cols + rows) / 3));
    if (!keyCells.length) break;
    const key = keyCells[0];
    if (key === gate || key === dead) continue;
    const closed = bfs(maze, maze.start, maze.exit, gate).dist;
    if (closed[key] < 0) continue; // key behind its own gate: reject
    maze.gate = gate;
    maze.key = key;
    maze.gatedFlower = dead;
    maze.flowers = [...maze.flowers.slice(0, -1), dead];
    taken.add(gate);
    break;
  }

  // Warden wasps patrol straight corridors, ping-pong, one cell per bee
  // step. Their beat never covers the start, hive, key or gate.
  const runs = [];
  for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
    for (const [dx, dy] of [[1, 0], [0, 1]]) {
      const path = [];
      let cx = x, cy = y;
      while (cx < cols && cy < rows) {
        const i = cellIndex(maze, cx, cy);
        path.push(i);
        const stepDir = DIRS.find((d) => d.dx === dx && d.dy === dy);
        if (walls[i] & stepDir.wall) break;
        cx += dx; cy += dy;
      }
      if (path.length >= 5) runs.push(path.slice(0, 6));
    }
  }
  const wardenCount = garden.cols >= 19 ? 2 : 1;
  for (const path of rng.shuffled(runs)) {
    if (maze.wardens.length >= wardenCount) break;
    if (path.some((i) => i === maze.start || i === maze.exit ||
        i === maze.key || i === maze.gate)) continue;
    if (maze.wardens.some((w) => w.path.some((i) => path.includes(i)))) continue;
    maze.wardens.push({ path });
  }
  return maze;
}

// BFS results are reused heavily during placement; cache per maze object.
const bfsCaches = new WeakMap();
function bfsCache(maze, from) {
  let cache = bfsCaches.get(maze);
  if (!cache) { cache = new Map(); bfsCaches.set(maze, cache); }
  if (!cache.has(from)) cache.set(from, bfs(maze, from));
  return cache.get(from);
}
