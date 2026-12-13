// One run of Honeywake as a small state machine. Rendering and input read
// and poke this; the rules themselves live here so tests can drive a whole
// run headlessly and check every invariant in INVARIANTS.md.

import { RULES } from './config.js';
import { buildMaze, openNeighbours, cellXY } from './maze.js';
import { optimalRoute, hintCells } from './solver.js';

export const PHASE = { TITLE: 'title', PLAY: 'play', PAUSE: 'pause', WIN: 'win', LOSE: 'lose' };

export function newRun(garden, mode, seed) {
  const maze = buildMaze(garden, seed);
  const targets = maze.key >= 0 ? [...maze.flowers, maze.key] : maze.flowers;
  const optimal = optimalRoute(maze, maze.start, targets);
  return {
    garden, mode, seed, maze,
    phase: PHASE.PLAY,
    bee: maze.start,
    facing: 1,                 // 1 = right, -1 = left, for the sprite flip
    visited: new Set([maze.start]),
    route: [maze.start],       // the golden thread, in order
    pollenMask: 0,             // bit i = flower i collected; only ever grows
    hasKey: maze.key < 0,      // moon key opens the vine gate
    wardens: maze.wardens.map((w) => ({ path: w.path, at: 0, dir: 1 })),
    calm: false,               // title/staged scenes: wardens hold still
    nectarTaken: new Set(),
    nectarCombo: 0,            // nectar gathered without a wasted detour
    steps: 0,
    optimalSteps: optimal.steps,
    optimalPath: optimal.path,
    hintsLeft: RULES.hintsPerRun,
    hint: [],                  // cells the current hint is showing
    hintUntil: 0,
    startedAt: null,           // clock starts on the first step, not before
    pausedMs: 0,
    pauseBeganAt: null,
    finishedMs: null,
    ghostAt: 0,                // ghost progress along optimalPath (Sprint)
    events: [],                // drained by audio/particles each frame
  };
}

export const pollenCount = (run) =>
  run.maze.flowers.filter((_, i) => run.pollenMask & (1 << i)).length;
export const pollenDone = (run) => pollenCount(run) === run.maze.flowers.length;
export const remainingFlowers = (run) =>
  run.maze.flowers.filter((_, i) => !(run.pollenMask & (1 << i)));
/** Everything the optimal route still has to visit, key included. */
export const remainingTargets = (run) =>
  run.hasKey ? remainingFlowers(run) : [...remainingFlowers(run), run.maze.key];
export const flightMapShare = (run) =>
  run.visited.size / (run.maze.cols * run.maze.rows);

/** Elapsed run time; frozen while paused and after the finish. */
export function elapsedMs(run, now) {
  if (run.startedAt === null) return 0;
  if (run.finishedMs !== null) return run.finishedMs;
  const paused = run.pausedMs + (run.pauseBeganAt ? now - run.pauseBeganAt : 0);
  return Math.max(0, now - run.startedAt - paused);
}

function collectAt(run, cell) {
  const flower = run.maze.flowers.indexOf(cell);
  if (flower !== -1 && !(run.pollenMask & (1 << flower))) {
    run.pollenMask |= 1 << flower;
    run.events.push({ type: 'pollen', cell, count: pollenCount(run) });
    if (pollenDone(run)) run.events.push({ type: 'hive-open', cell: run.maze.exit });
  }
  if (cell === run.maze.key && !run.hasKey) {
    run.hasKey = true;
    run.events.push({ type: 'key', cell });
  }
  if (run.maze.nectar.includes(cell) && !run.nectarTaken.has(cell)) {
    run.nectarTaken.add(cell);
    run.nectarCombo += 1;
    run.events.push({ type: 'nectar', cell, combo: run.nectarCombo });
  }
}

function arrive(run, cell, now) {
  run.bee = cell;
  run.visited.add(cell);
  run.route.push(cell);
  collectAt(run, cell);
  if (cell === run.maze.exit && pollenDone(run)) {
    run.phase = PHASE.WIN;
    run.finishedMs = elapsedMs(run, now);
    run.events.push({ type: 'win', cell });
  }
}

/**
 * Wardens advance one cell per bee step, ping-pong along their beat.
 * Meeting one stings: the bee is knocked back along her own thread and
 * drops a nectar. Deterministic, so a careful player can time the beat.
 */
function advanceWardens(run) {
  if (run.calm || run.phase !== PHASE.PLAY) return;
  for (const w of run.wardens) {
    w.at += w.dir;
    if (w.at >= w.path.length - 1) { w.at = w.path.length - 1; w.dir = -1; }
    if (w.at <= 0) { w.at = 0; w.dir = 1; }
    if (w.path[w.at] === run.bee) {
      const back = run.route[Math.max(0, run.route.length - 7)];
      run.bee = back;
      run.route.push(back);
      run.visited.add(back);
      if (run.nectarTaken.size) {
        run.nectarTaken.delete([...run.nectarTaken].pop());
      }
      run.events.push({ type: 'sting', cell: back });
    }
  }
}

/**
 * Try to step one cell in direction `dirName`. Returns true when the bee
 * moved. Walls refuse the step and cost nothing; the hive refuses entry
 * until every flower's pollen is gathered, and the vine gate until the
 * moon key is held. Both say so.
 */
export function step(run, dirName, now) {
  if (run.phase !== PHASE.PLAY) return false;
  const move = openNeighbours(run.maze, run.bee).find((m) => m.dir.name === dirName);
  if (!move) { run.events.push({ type: 'wall', cell: run.bee }); return false; }
  if (move.to === run.maze.exit && !pollenDone(run)) {
    run.events.push({ type: 'hive-locked', cell: run.maze.exit });
    return false;
  }
  if (move.to === run.maze.gate && !run.hasKey) {
    run.events.push({ type: 'gate-locked', cell: run.maze.gate });
    return false;
  }
  if (run.startedAt === null) run.startedAt = now;
  run.steps += 1;
  if (move.dir.dx !== 0) run.facing = move.dir.dx;
  arrive(run, move.to, now);
  advanceWardens(run);
  return true;
}

/** Hop through a violet jump ring for exactly one step. */
export function jump(run, now) {
  if (run.phase !== PHASE.PLAY) return false;
  const partner = run.maze.ringPartner.get(run.bee);
  if (partner === undefined) return false;
  if (run.startedAt === null) run.startedAt = now;
  run.steps += RULES.jumpCost;
  run.events.push({ type: 'jump', cell: partner });
  arrive(run, partner, now);
  advanceWardens(run);
  return true;
}

/** Spend a hint: reveal the next steps of the optimal route from here. */
export function useHint(run, now) {
  if (run.phase !== PHASE.PLAY || run.hintsLeft <= 0) return false;
  run.hintsLeft -= 1;
  run.hint = hintCells(run.maze, run.bee, remainingTargets(run),
    RULES.hintSteps, run.hasKey);
  run.hintUntil = now + 4000;
  run.events.push({ type: 'hint', cell: run.bee });
  return true;
}

export function togglePause(run, now) {
  if (run.phase === PHASE.PLAY) {
    run.phase = PHASE.PAUSE;
    run.pauseBeganAt = now;
  } else if (run.phase === PHASE.PAUSE) {
    run.phase = PHASE.PLAY;
    run.pausedMs += now - run.pauseBeganAt;
    run.pauseBeganAt = null;
  }
}

/**
 * Advance time-driven parts: the Sprint ghost glides along the optimal
 * route, and reaching the hive first ends the race.
 */
export function tick(run, dtSeconds) {
  if (run.phase !== PHASE.PLAY || !run.mode.ghost || run.startedAt === null) return;
  run.ghostAt = Math.min(
    run.optimalPath.length - 1,
    run.ghostAt + dtSeconds / RULES.ghostPace,
  );
  if (run.ghostAt >= run.optimalPath.length - 1) {
    run.phase = PHASE.LOSE;
    run.events.push({ type: 'ghost-wins', cell: run.maze.exit });
  }
}

/** Where the ghost bee is right now, as fractional cell coordinates. */
export function ghostPosition(run) {
  const i = Math.floor(run.ghostAt);
  const a = cellXY(run.maze, run.optimalPath[i]);
  const b = cellXY(run.maze, run.optimalPath[Math.min(i + 1, run.optimalPath.length - 1)]);
  const f = run.ghostAt - i;
  // A ring hop is a teleport, not a glide across the garden.
  if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1) return f < 0.5 ? a : b;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
}

/** Honey efficiency and its S/A/B/C grade for a finished (or any) run. */
export function rating(run) {
  const efficiency = run.steps > 0 ? run.optimalSteps / run.steps : 1;
  const band = RULES.ratingBands.find((b) => efficiency >= b.at);
  return { efficiency, grade: band.grade, word: band.word };
}

/** Best results persist per garden+mode+seed in the browser. */
export function bestKey(run) {
  return 'honeywake-best:' + run.mode.id + ':' + run.garden.id + ':' + run.seed;
}
export function loadBest(storage, run) {
  try {
    const raw = storage.getItem(bestKey(run));
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
export function saveBest(storage, run) {
  const prev = loadBest(storage, run);
  const entry = { steps: run.steps, ms: run.finishedMs, grade: rating(run).grade };
  if (!prev || entry.steps < prev.steps) {
    try { storage.setItem(bestKey(run), JSON.stringify(entry)); } catch { /* private mode */ }
    return entry;
  }
  return prev;
}
