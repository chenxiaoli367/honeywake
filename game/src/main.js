// Honeywake main loop: owns the current run, glides the bee between cells,
// turns input intents into steps, drains run events into sound and
// particles, and stages deterministic screenshot scenes via ?shot=.

import { GARDENS, MODES, LAYOUT } from './config.js';
import { sceneGeometry, renderStaticLayer, drawGarden, cellCenter, pixelToCell } from './art.js';
import { drawPanel, drawOverlay } from './hud.js';
import { createAudio } from './audio.js';
import { createInput } from './input.js';
import { bfs, pathFrom, cellXY, openNeighbours } from './maze.js';
import { dailySeed, freshSeed } from './rng.js';
import {
  newRun, step, jump, useHint, togglePause, tick, loadBest, saveBest, PHASE,
} from './state.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const params = new URLSearchParams(location.search);
const audio = createAudio();

let screen = 'title'; // title | play (pause/win/lose read from run.phase)
let run, geo, staticLayer, buttons = [];
let beePixel = { x: 0, y: 0 };
let walkQueue = [];   // directions queued by click-to-fly
let walkAt = 0;
let particles = [];
let toast = null;     // {text, until}
const shot = params.get('shot');
const frozenNow = 1_000_000; // screenshot scenes run on a fixed clock

function startRun(modeId, gardenIndex, seed) {
  const mode = MODES.find((m) => m.id === modeId) ?? MODES[0];
  const garden = GARDENS[Math.min(gardenIndex ?? mode.garden, GARDENS.length - 1)];
  run = newRun(garden, mode, seed ?? (mode.daily ? dailySeed() : freshSeed()));
  geo = sceneGeometry(run.maze);
  staticLayer = renderStaticLayer(run, geo);
  beePixel = cellCenter(geo, run.maze, run.bee);
  walkQueue = [];
  particles = [];
  toast = null;
}

function burst(cell, colour, count = 16) {
  const c = cellCenter(geo, run.maze, cell);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const speed = 0.4 + Math.random() * 1.6;
    particles.push({
      x: c.x, y: c.y,
      vx: Math.cos(a) * speed, vy: Math.sin(a) * speed - 0.7,
      r: 2 + Math.random() * 3, life: 1, colour,
    });
  }
}

function drainEvents(now) {
  for (const event of run.events.splice(0)) {
    audio.play(event);
    if (event.type === 'pollen') burst(event.cell, '#ffd54f', 22);
    if (event.type === 'nectar') burst(event.cell, '#aee6ff', 14 + event.combo * 4);
    if (event.type === 'jump') burst(event.cell, '#c39bff', 20);
    if (event.type === 'win') {
      burst(event.cell, '#ffe082', 60);
      saveBest(localStorage, run);
    }
    if (event.type === 'hive-locked') {
      toast = { text: 'The hive is shut — gather every daisy first!', until: now + 2600 };
    }
    if (event.type === 'hive-open') {
      toast = { text: 'Every daisy gathered — the hive is open!', until: now + 3000 };
    }
  }
}

// A path step is a ring hop when it lands on the partner ring with no open
// passage between — rings can sit in adjacent cells (regression: ember
// seed-45), so Manhattan distance alone cannot tell.
const isRingHop = (a, b) =>
  run.maze.ringPartner.get(a) === b && !openNeighbours(run.maze, a).some((m) => m.to === b);

function fly(dir, now) {
  if (screen !== 'play' || run.phase !== PHASE.PLAY) return;
  walkQueue = [];
  step(run, dir, now);
  drainEvents(now);
}

/** Click-to-fly: walk the shortest path to a clicked corridor cell. */
function flyTo(cell, now) {
  if (cell < 0 || cell === run.bee) return;
  const { parent } = bfs(run.maze, run.bee);
  const path = pathFrom(parent, run.bee, cell);
  if (!path) return;
  walkQueue = [];
  for (let i = 1; i < path.length; i++) {
    const a = cellXY(run.maze, path[i - 1]);
    const b = cellXY(run.maze, path[i]);
    if (isRingHop(path[i - 1], path[i])) walkQueue.push('jump');
    else walkQueue.push(b.x > a.x ? 'right' : b.x < a.x ? 'left' : b.y > a.y ? 'down' : 'up');
  }
  walkAt = now;
}

function nextAfterWin() {
  if (run.mode.sequential) {
    const idx = GARDENS.indexOf(run.garden);
    if (idx + 1 < GARDENS.length) {
      startRun(run.mode.id, idx + 1, run.seed);
      screen = 'play';
      return;
    }
  }
  startRun(run.mode.id, run.mode.garden, run.mode.daily ? dailySeed() : freshSeed());
  screen = 'play';
}

const input = createInput(canvas, {
  unlockAudio: () => audio.unlock(),
  fly: (dir) => fly(dir, performance.now()),
  jumpOrBegin: () => {
    const now = performance.now();
    if (screen === 'title') { screen = 'play'; return; }
    if (screen === 'play' && run.phase === PHASE.PLAY) { jump(run, now); drainEvents(now); }
  },
  begin: () => {
    if (screen === 'title') screen = 'play';
    else if (run.phase === PHASE.PAUSE) togglePause(run, performance.now());
    else if (run.phase === PHASE.WIN || run.phase === PHASE.LOSE) nextAfterWin();
  },
  hint: () => { const now = performance.now(); useHint(run, now); drainEvents(now); },
  pause: () => { if (screen === 'play') togglePause(run, performance.now()); },
  restart: () => {
    startRun(run.mode.id, GARDENS.indexOf(run.garden),
      run.mode.daily ? dailySeed() : freshSeed());
    screen = 'play';
  },
  mute: () => audio.toggleMute(),
  modeKey: (n) => {
    const mode = MODES[n - 1];
    if (mode) { startRun(mode.id, mode.garden); screen = 'title'; }
  },
  tap: (x, y) => {
    const now = performance.now();
    const hit = buttons.find((b) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h);
    if (hit) {
      if (hit.id === 'hint') { useHint(run, now); drainEvents(now); }
      else if (hit.id === 'pause') togglePause(run, now);
      else if (hit.id === 'begin') screen = 'play';
      else if (hit.id === 'next') nextAfterWin();
      else if (hit.id.startsWith('mode:')) startRun(hit.id.slice(5));
      return;
    }
    if (screen === 'title') { screen = 'play'; return; }
    if (screen === 'play' && run.phase === PHASE.PLAY) {
      const cell = pixelToCell(geo, run.maze, x, y);
      if (cell === run.bee) { jump(run, now); drainEvents(now); }
      else flyTo(cell, now);
    }
  },
  longPress: (x, y) => {
    if (screen === 'play' && run.phase === PHASE.PLAY) {
      flyTo(pixelToCell(geo, run.maze, x, y), performance.now());
    }
  },
});

// Shareable seed link: press C to copy this exact garden's URL.
window.addEventListener('keydown', (e) => {
  if (e.code !== 'KeyC') return;
  const url = new URL(location.href);
  url.search = '';
  url.searchParams.set('mode', run.mode.id);
  url.searchParams.set('garden', String(GARDENS.indexOf(run.garden)));
  url.searchParams.set('seed', run.seed);
  navigator.clipboard?.writeText(url.toString()).catch(() => {});
  toast = { text: 'Seed link copied — share this exact garden!', until: performance.now() + 2600 };
});

function frame(now) {
  const t = shot ? 12.0 : now / 1000;
  const clock = shot ? frozenNow : now;
  input.poll(now);

  if (screen === 'play' && run.phase === PHASE.PLAY && !shot) {
    tick(run, 1 / 60);
    drainEvents(now);
    if (walkQueue.length && now >= walkAt) {
      const move = walkQueue.shift();
      if (move === 'jump') jump(run, now); else step(run, move, now);
      drainEvents(now);
      walkAt = now + 115;
    }
  }
  if (run.hint.length && clock > run.hintUntil) run.hint = [];

  // Glide the sprite toward its cell; a ring hop snaps with a sparkle.
  const target = cellCenter(geo, run.maze, run.bee);
  const dx = target.x - beePixel.x, dy = target.y - beePixel.y;
  if (Math.hypot(dx, dy) > geo.cell * 1.6) beePixel = { ...target };
  else { beePixel.x += dx * 0.32; beePixel.y += dy * 0.32; }

  particles = particles.filter((p) => p.life > 0);
  for (const p of particles) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.03; p.life -= 0.022;
  }

  drawGarden(ctx, run, geo, staticLayer, t, beePixel, particles);
  const ui = {
    now: clock,
    muted: audio.muted,
    best: loadBest(localStorage, run),
    nextLabel: run.mode.sequential && GARDENS.indexOf(run.garden) + 1 < GARDENS.length
      ? 'Enter — next garden: ' + GARDENS[GARDENS.indexOf(run.garden) + 1].name
      : 'Enter — fly a new garden',
  };
  buttons = drawPanel(ctx, run, t, ui);
  const overlay = screen === 'title' ? 'title'
    : run.phase === PHASE.PAUSE ? 'pause'
    : run.phase === PHASE.WIN ? 'win'
    : run.phase === PHASE.LOSE ? 'lose' : 'play';
  buttons = buttons.concat(drawOverlay(ctx, run, overlay, t, ui));

  if (toast && clock < toast.until) {
    ctx.font = 'bold 21px Georgia, serif';
    const w = ctx.measureText(toast.text).width + 44;
    const x = LAYOUT.mazeX + (LAYOUT.mazeW - w) / 2;
    ctx.fillStyle = 'rgba(7,13,32,0.88)';
    ctx.beginPath(); ctx.roundRect(x, LAYOUT.height - 74, w, 46, 14); ctx.fill();
    ctx.strokeStyle = 'rgba(255,213,79,0.6)'; ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ffe9a3';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(toast.text, x + w / 2, LAYOUT.height - 50);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
  if (!shot) requestAnimationFrame(frame);
}

/**
 * Deterministic screenshot scenes: real gameplay states reached by walking
 * the optimal route, so every shot shows maze, EXIT, flight map, timer and
 * steps mid-run. ?shot=cover|mist|sprint|win
 */
function stageShot(name) {
  const walkShare = (share, seconds) => {
    const upto = Math.floor((run.optimalPath.length - 1) * share);
    let now = frozenNow - seconds * 1000;
    for (let i = 1; i <= upto; i++) {
      const a = cellXY(run.maze, run.optimalPath[i - 1]);
      const b = cellXY(run.maze, run.optimalPath[i]);
      if (isRingHop(run.optimalPath[i - 1], run.optimalPath[i])) jump(run, now);
      else step(run, b.x > a.x ? 'right' : b.x < a.x ? 'left' : b.y > a.y ? 'down' : 'up', now);
      now += 400;
    }
    run.events.length = 0;
    beePixel = cellCenter(geo, run.maze, run.bee);
  };
  // Explore like a curious player: nearest unvisited corridor first, until
  // the flight map is richly filled. A real reachable state, just staged.
  const exploreTo = (share, seconds) => {
    let now = frozenNow - seconds * 1000;
    const total = run.maze.cols * run.maze.rows;
    for (let guard = 0; guard < 900 && run.visited.size / total < share; guard++) {
      const { dist, parent } = bfs(run.maze, run.bee);
      let target = -1, best = Infinity;
      for (let i = 0; i < total; i++) {
        if (i === run.maze.exit || run.visited.has(i) || dist[i] < 0) continue;
        if (dist[i] < best) { best = dist[i]; target = i; }
      }
      if (target === -1) break;
      const path = pathFrom(parent, run.bee, target);
      for (let i = 1; i < path.length; i++) {
        const a = cellXY(run.maze, path[i - 1]);
        const b = cellXY(run.maze, path[i]);
        if (isRingHop(path[i - 1], path[i])) jump(run, now);
        else step(run, b.x > a.x ? 'right' : b.x < a.x ? 'left' : b.y > a.y ? 'down' : 'up', now);
        now += 350;
        if (run.phase !== PHASE.PLAY) break;
      }
      if (run.phase !== PHASE.PLAY) break;
    }
    run.events.length = 0;
    beePixel = cellCenter(geo, run.maze, run.bee);
  };
  // Four shots, four gardens: ember cover, dewdrop mist, violet sprint,
  // clover win — the five-garden journey is visible, not just claimed.
  if (name === 'cover') {
    startRun('journey', 3, 'honey-2026');
    exploreTo(0.44, 96);
    useHint(run, frozenNow);
    run.events.length = 0;
  } else if (name === 'mist') {
    startRun('mist', 0, 'honey-2026');
    walkShare(0.72, 49);
  } else if (name === 'sprint') {
    startRun('sprint', 2, 'honey-42');
    walkShare(0.42, 19);
    run.ghostAt = (run.optimalPath.length - 1) * 0.56;
  } else if (name === 'win') {
    startRun('journey', 1, 'honey-2026');
    walkShare(1, 63);
    run.finishedMs = 63_000;
  }
  screen = 'play';
}

if (shot) {
  stageShot(shot);
  frame(frozenNow);
  window.__honeywakeReady = true;
} else {
  startRun(params.get('mode') ?? 'journey',
    params.has('garden') ? Number(params.get('garden')) : undefined,
    params.get('seed') ?? undefined);
  if (params.has('seed')) screen = 'play';
  requestAnimationFrame(frame);
}
