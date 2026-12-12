// Honeywake property tests — no dependencies, run with `node --test`.
// Every property names the seed that broke it, so a failure replays exactly.
// See INVARIANTS.md for which claims are proved and which are searched.

import test from 'node:test';
import assert from 'node:assert/strict';
import { GARDENS, MODES } from '../game/src/config.js';
import { buildMaze, bfs, openNeighbours, cellXY } from '../game/src/maze.js';
import { optimalRoute, hintCells } from '../game/src/solver.js';
import {
  newRun, step, jump, useHint, togglePause, elapsedMs, pollenCount,
  pollenDone, remainingFlowers, rating, PHASE,
} from '../game/src/state.js';
import { makeRng } from '../game/src/rng.js';

const SEEDS = Array.from({ length: 240 }, (_, i) => 'seed-' + i);
const dirName = (maze, a, b) => {
  const A = cellXY(maze, a), B = cellXY(maze, b);
  return B.x > A.x ? 'right' : B.x < A.x ? 'left' : B.y > A.y ? 'down' : 'up';
};
const isHop = (maze, a, b) =>
  maze.ringPartner.get(a) === b && !openNeighbours(maze, a).some((m) => m.to === b);

/** Independent oracle: BFS over the full (cell, pollen-mask) state space. */
function oracleOptimal(maze) {
  const n = maze.flowers.length;
  const flowerAt = new Map(maze.flowers.map((c, i) => [c, i]));
  const full = (1 << n) - 1;
  const seen = new Set([maze.start + ':0']);
  let frontier = [[maze.start, 0]];
  for (let steps = 0; frontier.length; steps++) {
    const next = [];
    for (const [cell, mask] of frontier) {
      if (cell === maze.exit && mask === full) return steps;
      const moves = openNeighbours(maze, cell).map((m) => m.to);
      const partner = maze.ringPartner.get(cell);
      if (partner !== undefined) moves.push(partner);
      for (const to of moves) {
        if (to === maze.exit && mask !== full) continue; // hive locked
        let m2 = mask;
        if (flowerAt.has(to)) m2 |= 1 << flowerAt.get(to);
        const key = to + ':' + m2;
        if (!seen.has(key)) { seen.add(key); next.push([to, m2]); }
      }
    }
    frontier = next;
  }
  return Infinity;
}

test('every garden is connected, start differs from exit, placements disjoint', () => {
  for (const garden of GARDENS) for (const seed of SEEDS) {
    const maze = buildMaze(garden, seed);
    const { dist } = bfs(maze, maze.start);
    assert.ok(dist.every((d) => d >= 0), `disconnected ${garden.id} ${seed}`);
    assert.notEqual(maze.start, maze.exit);
    const placed = [...maze.flowers, ...maze.nectar, ...maze.rings];
    assert.equal(new Set(placed).size, placed.length, `overlap ${garden.id} ${seed}`);
    assert.ok(!placed.includes(maze.start) && !placed.includes(maze.exit));
    assert.equal(maze.flowers.length, garden.flowers);
    assert.equal(maze.rings.length, 2);
  }
});

test('solver optimum equals the full-state oracle optimum', () => {
  for (const garden of GARDENS) for (const seed of SEEDS.slice(0, 60)) {
    const maze = buildMaze(garden, seed);
    assert.equal(optimalRoute(maze, maze.start, maze.flowers).steps,
      oracleOptimal(maze), `suboptimal ${garden.id} ${seed}`);
  }
});

test('replaying the optimal route wins in exactly the optimal steps', () => {
  for (const garden of GARDENS) for (const seed of SEEDS.slice(0, 80)) {
    const run = newRun(garden, MODES[0], seed);
    let now = 1000;
    for (let i = 1; i < run.optimalPath.length; i++) {
      const a = run.optimalPath[i - 1], b = run.optimalPath[i];
      const ok = isHop(run.maze, a, b) ? jump(run, now) : step(run, dirName(run.maze, a, b), now);
      assert.ok(ok, `route blocked ${garden.id} ${seed} step ${i}`);
      now += 100;
    }
    assert.equal(run.phase, PHASE.WIN, `${garden.id} ${seed}`);
    assert.equal(run.steps, run.optimalSteps);
    assert.equal(rating(run).grade, 'S');
  }
});

test('pollen mask only grows; steps count legal moves only', () => {
  const rng = makeRng('wander');
  for (const seed of SEEDS.slice(0, 60)) {
    const run = newRun(GARDENS[2], MODES[0], seed);
    let mask = 0, moves = 0;
    for (let i = 0; i < 400 && run.phase === PHASE.PLAY; i++) {
      const dir = ['up', 'right', 'down', 'left'][rng.int(4)];
      if (step(run, dir, 1000 + i * 50)) moves++;
      assert.equal(run.pollenMask & mask, mask, `mask shrank ${seed}`);
      mask = run.pollenMask;
      assert.equal(run.steps, moves);
      assert.equal(run.route.length, moves + 1);
    }
  }
});

test('the hive stays locked until every flower is gathered', () => {
  for (const seed of SEEDS.slice(0, 40)) {
    const run = newRun(GARDENS[0], MODES[0], seed);
    // Teleport beside the exit with no pollen and try to enter.
    const neighbour = openNeighbours(run.maze, run.maze.exit)[0];
    run.bee = neighbour.to;
    const into = dirName(run.maze, run.bee, run.maze.exit);
    assert.equal(step(run, into, 1000), false, `entered locked hive ${seed}`);
    assert.notEqual(run.phase, PHASE.WIN);
  }
});

test('a jump ring hop costs exactly one step and lands on the partner', () => {
  const run = newRun(GARDENS[2], MODES[0], 'ring-check');
  run.bee = run.maze.rings[0];
  assert.equal(jump(run, 1000), true);
  assert.equal(run.bee, run.maze.rings[1]);
  assert.equal(run.steps, 1);
  run.bee = run.maze.start;
  assert.equal(jump(run, 2000), false);
  assert.equal(run.steps, 1);
});

test('hints are a prefix of the optimal route and run out after three', () => {
  const run = newRun(GARDENS[2], MODES[0], 'hint-check');
  for (let h = 0; h < 3; h++) {
    assert.equal(useHint(run, 1000), true);
    const optimal = optimalRoute(run.maze, run.bee, remainingFlowers(run)).path;
    assert.deepEqual(run.hint, optimal.slice(1, 8));
    assert.deepEqual(run.hint, hintCells(run.maze, run.bee, remainingFlowers(run), 7));
  }
  assert.equal(useHint(run, 1000), false);
});

test('the clock starts on the first step and freezes while paused', () => {
  const run = newRun(GARDENS[0], MODES[0], 'clock-check');
  assert.equal(elapsedMs(run, 5000), 0);
  const dir = openNeighbours(run.maze, run.bee)[0].dir.name;
  step(run, dir, 5000);
  assert.equal(elapsedMs(run, 8000), 3000);
  togglePause(run, 8000);
  assert.equal(elapsedMs(run, 20000), 3000);
  togglePause(run, 20000);
  assert.equal(elapsedMs(run, 21500), 4500);
});

test('same seed, same garden — byte for byte', () => {
  for (const garden of GARDENS) {
    const a = buildMaze(garden, 'determinism');
    const b = buildMaze(garden, 'determinism');
    assert.deepEqual([...a.walls], [...b.walls]);
    assert.deepEqual(a.flowers, b.flowers);
    assert.deepEqual(a.rings, b.rings);
    const c = buildMaze(garden, 'determinism-2');
    assert.notDeepEqual([...a.walls], [...c.walls]);
  }
});

test('regression: optimum never routes through the locked hive (dewdrop seed-39)', () => {
  const run = newRun(GARDENS[0], MODES[0], 'seed-39');
  const exitAt = run.optimalPath.indexOf(run.maze.exit);
  assert.equal(exitAt, run.optimalPath.length - 1, 'exit appears only as the final cell');
  for (const garden of GARDENS) for (const seed of SEEDS) {
    const maze = buildMaze(garden, seed);
    const { dist } = bfs(maze, maze.start);
    assert.ok(dist.every((d) => d >= 0), `unreachable without hive ${garden.id} ${seed}`);
  }
});

test('regression: adjacent jump rings still replay (ember seed-45)', () => {
  const run = newRun(GARDENS[3], MODES[0], 'seed-45');
  let now = 1000;
  for (let i = 1; i < run.optimalPath.length; i++) {
    const a = run.optimalPath[i - 1], b = run.optimalPath[i];
    const ok = isHop(run.maze, a, b) ? jump(run, now) : step(run, dirName(run.maze, a, b), now);
    assert.ok(ok, 'blocked at step ' + i);
    now += 100;
  }
  assert.equal(run.phase, PHASE.WIN);
  assert.equal(run.steps, run.optimalSteps);
});

test('walls refuse steps for free; rating bands are monotone', () => {
  const run = newRun(GARDENS[0], MODES[0], 'wall-check');
  const open = new Set(openNeighbours(run.maze, run.bee).map((m) => m.dir.name));
  for (const dir of ['up', 'right', 'down', 'left']) {
    if (!open.has(dir)) assert.equal(step(run, dir, 1000), false);
  }
  assert.equal(run.steps, 0);
  const grades = [1, 0.95, 0.8, 0.6, 0.3].map((eff) => {
    run.steps = Math.round(run.optimalSteps / eff);
    return rating(run).grade;
  });
  assert.deepEqual(grades, ['S', 'S', 'A', 'B', 'C']);
  assert.ok(pollenCount(run) === 0 && !pollenDone(run));
});
