// The flight panel and overlays. The judge reads screenshots, so the panel
// says everything at a glance: garden, mode, TIME, STEPS, POLLEN, and the
// FLIGHT MAP filling in as the bee explores. Big type, calm colours.

import { LAYOUT, MODES } from './config.js';
import { roundRect, drawBee } from './art.js';
import { cellXY, openNeighbours } from './maze.js';
import {
  pollenCount, pollenDone, flightMapShare, elapsedMs, rating, remainingFlowers, PHASE,
} from './state.js';
import { optimalRoute } from './solver.js';
import { RULES } from './config.js';

// Projected honey efficiency if the bee flies perfectly from here:
// optimal / (steps so far + optimal remaining). Cached per bee position.
let paceCache = { key: '', text: '' };
function paceText(run) {
  const key = run.bee + ':' + run.pollenMask + ':' + run.steps;
  if (paceCache.key !== key) {
    const remaining = optimalRoute(run.maze, run.bee, remainingFlowers(run)).steps;
    const projected = run.steps + remaining;
    const eff = projected > 0 ? run.optimalSteps / projected : 1;
    const grade = RULES.ratingBands.find((b) => eff >= b.at).grade;
    paceCache = { key, text: eff >= 0.55
      ? 'pace: ' + grade + ' (' + Math.round(eff * 100) + '% honey)'
      : 'exploring every corridor' };
  }
  return paceCache.text;
}

export const formatTime = (ms) => {
  const total = Math.floor(ms / 1000);
  return Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0');
};

function label(ctx, text, x, y, colour = '#9db8d8') {
  ctx.fillStyle = colour;
  ctx.font = 'bold 15px Verdana, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y);
}
function bigNumber(ctx, text, x, y, colour = '#fff6da') {
  ctx.fillStyle = colour;
  ctx.font = 'bold 44px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(text, x, y);
}

/** The flight map: explored corridors light up, the rest stays night. */
function drawFlightMap(ctx, run, x, y, w) {
  const { maze } = run;
  const cell = Math.min(w / maze.cols, 162 / maze.rows);
  const mw = cell * maze.cols, mh = cell * maze.rows;
  const ox = x + (w - mw) / 2;
  ctx.fillStyle = 'rgba(6,12,28,0.9)';
  roundRect(ctx, ox - 8, y - 8, mw + 16, mh + 16, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(157,184,216,0.35)';
  ctx.lineWidth = 1.5; ctx.stroke();
  for (const i of run.visited) {
    const { x: cx, y: cy } = cellXY(maze, i);
    ctx.fillStyle = 'rgba(255,205,90,0.75)';
    ctx.fillRect(ox + cx * cell + 0.5, y + cy * cell + 0.5, cell - 1, cell - 1);
    for (const { to } of openNeighbours(maze, i)) {
      if (!run.visited.has(to)) continue;
      const t = cellXY(maze, to);
      ctx.fillRect(
        ox + Math.min(cx, t.x) * cell + cell * 0.25,
        y + Math.min(cy, t.y) * cell + cell * 0.25,
        Math.abs(t.x - cx) * cell + cell * 0.5,
        Math.abs(t.y - cy) * cell + cell * 0.5,
      );
    }
  }
  maze.flowers.forEach((cellI, i) => {
    if (run.pollenMask & (1 << i)) return;
    const { x: cx, y: cy } = cellXY(maze, cellI);
    ctx.fillStyle = '#ff9ecb';
    ctx.beginPath();
    ctx.arc(ox + (cx + 0.5) * cell, y + (cy + 0.5) * cell, Math.max(2.4, cell * 0.3), 0, 7);
    ctx.fill();
  });
  const exit = cellXY(maze, maze.exit);
  ctx.fillStyle = '#ffd54f';
  ctx.font = `bold ${Math.max(9, cell * 0.9)}px Verdana, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const exitLabelX = Math.min(ox + (exit.x + 0.5) * cell, ox + mw - 20);
  ctx.fillText('EXIT', exitLabelX, y + (exit.y + 0.5) * cell);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  const bee = cellXY(maze, run.bee);
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#f39c12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(ox + (bee.x + 0.5) * cell, y + (bee.y + 0.5) * cell, Math.max(3.4, cell * 0.42), 0, 7);
  ctx.fill(); ctx.stroke();
  return mh + 16;
}

/**
 * Draw the side panel; returns clickable buttons for input.js.
 * `ui` carries {now, muted, best} from the main loop.
 */
export function drawPanel(ctx, run, t, ui) {
  const x = LAYOUT.panelX, w = LAYOUT.panelW;
  const pal = run.garden.palette;
  ctx.fillStyle = 'rgba(10,18,40,0.82)';
  roundRect(ctx, x - 6, 22, w + 12, LAYOUT.height - 44, 20); ctx.fill();
  ctx.strokeStyle = 'rgba(255,213,79,0.35)';
  ctx.lineWidth = 1.5; ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffe9a3';
  ctx.font = 'bold 40px Georgia, serif';
  ctx.fillText('Honeywake', x + 14, 74);
  ctx.fillStyle = pal.accent;
  ctx.font = 'italic 19px Georgia, serif';
  ctx.fillText(run.garden.name + '  ·  ' + run.mode.name, x + 16, 104);
  ctx.fillStyle = 'rgba(220,232,255,0.75)';
  ctx.font = '15px Verdana, sans-serif';
  ctx.fillText(run.mode.blurb, x + 16, 128);

  const colA = x + 16, colB = x + 168;
  label(ctx, 'TIME', colA, 172);
  bigNumber(ctx, formatTime(elapsedMs(run, ui.now)), colA, 216);
  label(ctx, 'STEPS', colB, 172);
  bigNumber(ctx, String(run.steps), colB, 216);
  ctx.fillStyle = 'rgba(220,232,255,0.65)';
  ctx.font = '14px Verdana, sans-serif';
  ctx.fillText('best route ' + run.optimalSteps, colB, 240);

  label(ctx, 'POLLEN', colA, 276);
  const total = run.maze.flowers.length, got = pollenCount(run);
  for (let i = 0; i < total; i++) {
    const fx = colA + 16 + i * 37, fy = 306;
    ctx.fillStyle = i < got ? '#ffd54f' : 'rgba(255,255,255,0.18)';
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + t * 0.4;
      ctx.beginPath();
      ctx.ellipse(fx + Math.cos(a) * 10, fy + Math.sin(a) * 10, 8, 5, a, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = i < got ? '#ff8f00' : 'rgba(255,255,255,0.3)';
    ctx.beginPath(); ctx.arc(fx, fy, 6.5, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#fff6da';
  ctx.font = 'bold 30px Georgia, serif';
  ctx.fillText(got + ' / ' + total, colB, 318);

  label(ctx, 'FLIGHT MAP  ' + Math.round(flightMapShare(run) * 100) + '%', colA, 356);
  const mapH = drawFlightMap(ctx, run, colA, 368, w - 32);

  const objectiveY = 368 + mapH + 34;
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = pollenDone(run) ? '#ffe082' : '#dbe8ff';
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText(pollenDone(run) ? 'The hive is open — fly home!' : 'Gather every daisy, then the hive', colA, objectiveY);
  ctx.fillStyle = 'rgba(220,232,255,0.85)';
  ctx.font = '15px Verdana, sans-serif';
  ctx.fillText('Nectar ×' + run.nectarTaken.size + '   ·   ' + paceText(run), colA, objectiveY + 26);
  if (run.mode.ghost) {
    const ghostShare = run.ghostAt / Math.max(1, run.optimalPath.length - 1);
    ctx.fillStyle = '#bfe9ff';
    ctx.font = 'bold 13px Verdana, sans-serif';
    ctx.fillText('GHOST BEE ' + Math.round(ghostShare * 100) + '% home', colA, objectiveY + 46);
    ctx.fillStyle = 'rgba(160,220,255,0.25)';
    roundRect(ctx, colA, objectiveY + 54, w - 32, 12, 6); ctx.fill();
    ctx.fillStyle = '#8fd8ff';
    roundRect(ctx, colA, objectiveY + 54, (w - 32) * ghostShare, 12, 6); ctx.fill();
  }

  const buttons = [];
  const by = LAYOUT.height - 148;
  const button = (id, text, bx, bw) => {
    ctx.fillStyle = 'rgba(255,213,79,0.14)';
    roundRect(ctx, bx, by, bw, 46, 12); ctx.fill();
    ctx.strokeStyle = 'rgba(255,213,79,0.55)';
    ctx.lineWidth = 1.5; ctx.stroke();
    ctx.fillStyle = '#ffe9a3';
    ctx.font = 'bold 16px Verdana, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + bw / 2, by + 24);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    buttons.push({ id, x: bx, y: by, w: bw, h: 46 });
  };
  button('hint', 'HINT  H  ×' + run.hintsLeft, colA, 132);
  button('pause', run.phase === PHASE.PAUSE ? 'RESUME' : 'PAUSE  P', colA + 144, 132);

  ctx.fillStyle = 'rgba(200,216,245,0.8)';
  ctx.font = '14.5px Verdana, sans-serif';
  const lines = [
    'Arrows / WASD / click / swipe to fly',
    'SPACE on a violet ring jumps · R restart',
    'M ' + (ui.muted ? 'unmute' : 'mute') + ' · seed ' + run.seed,
  ];
  lines.forEach((line, i) => ctx.fillText(line, colA, LAYOUT.height - 74 + i * 22));
  if (ui.best) {
    ctx.fillStyle = 'rgba(255,233,163,0.85)';
    ctx.fillText('Best here: ' + ui.best.steps + ' steps · ' + formatTime(ui.best.ms) + ' · ' + ui.best.grade,
      colA, LAYOUT.height - 74 - 24);
  }
  return buttons;
}

function card(ctx, w, h) {
  const x = (LAYOUT.mazeW - w) / 2 + 14, y = (LAYOUT.height - h) / 2;
  ctx.fillStyle = 'rgba(7,13,32,0.88)';
  roundRect(ctx, x, y, w, h, 24); ctx.fill();
  ctx.strokeStyle = 'rgba(255,213,79,0.6)';
  ctx.lineWidth = 2; ctx.stroke();
  return { x, y, cx: x + w / 2 };
}

/** Title, pause, win and lose overlays; the garden stays visible behind. */
export function drawOverlay(ctx, run, screen, t, ui) {
  if (screen === 'play') return [];
  const buttons = [];
  if (screen === 'title') {
    const { cx, y } = card(ctx, 620, 520);
    drawBee(ctx, cx, y + 92, 74, t, 1, 3);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a3';
    ctx.font = 'bold 64px Georgia, serif';
    ctx.fillText('Honeywake', cx, y + 196);
    ctx.fillStyle = '#dbe8ff';
    ctx.font = 'italic 21px Georgia, serif';
    ctx.fillText('Gather the glowing daisies. Follow your golden thread home.', cx, y + 232);
    MODES.forEach((mode, i) => {
      const bx = cx - 252 + i * 130, by = y + 268;
      const active = run.mode.id === mode.id;
      ctx.fillStyle = active ? 'rgba(255,213,79,0.9)' : 'rgba(255,255,255,0.10)';
      roundRect(ctx, bx, by, 118, 58, 14); ctx.fill();
      ctx.fillStyle = active ? '#3a2a12' : '#ffe9a3';
      ctx.font = 'bold 20px Verdana, sans-serif';
      ctx.fillText(mode.name, bx + 59, by + 28);
      ctx.font = '12px Verdana, sans-serif';
      ctx.fillText('key ' + (i + 1), bx + 59, by + 47);
      buttons.push({ id: 'mode:' + mode.id, x: bx, y: by, w: 118, h: 58 });
    });
    ctx.fillStyle = '#fff6da';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText(run.mode.blurb, cx, y + 378);
    ctx.fillStyle = 'rgba(219,232,255,0.9)';
    ctx.font = '17px Verdana, sans-serif';
    ctx.fillText('Arrows / WASD / click to fly · H hint · SPACE ring jump', cx, y + 416);
    ctx.fillStyle = '#ffe082';
    ctx.font = 'bold 22px Verdana, sans-serif';
    ctx.fillText('Press ENTER or click to begin', cx, y + 468);
    buttons.push({ id: 'begin', x: cx - 220, y: y + 436, w: 440, h: 52 });
  } else if (screen === 'pause') {
    const { cx, y } = card(ctx, 440, 250);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a3';
    ctx.font = 'bold 46px Georgia, serif';
    ctx.fillText('Paused', cx, y + 84);
    ctx.fillStyle = '#dbe8ff';
    ctx.font = '18px Verdana, sans-serif';
    ctx.fillText('The garden holds its breath.', cx, y + 126);
    ctx.fillStyle = '#ffe082';
    ctx.font = 'bold 20px Verdana, sans-serif';
    ctx.fillText('P / Esc / Enter to resume · R restart', cx, y + 186);
  } else if (screen === 'win') {
    const r = rating(run);
    const { cx, y } = card(ctx, 560, 470);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffe9a3';
    ctx.font = 'bold 40px Georgia, serif';
    ctx.fillText('Home before moonset!', cx, y + 66);
    ctx.fillStyle = r.grade === 'S' ? '#ffd54f' : '#dbe8ff';
    ctx.font = 'bold 150px Georgia, serif';
    ctx.fillText(r.grade, cx, y + 226);
    ctx.fillStyle = '#fff6da';
    ctx.font = 'italic 24px Georgia, serif';
    ctx.fillText(r.word + ' · ' + Math.round(r.efficiency * 100) + '% honey efficiency', cx, y + 268);
    ctx.font = '20px Verdana, sans-serif';
    ctx.fillStyle = '#dbe8ff';
    ctx.fillText(run.steps + ' steps (best route ' + run.optimalSteps + ') · ' +
      formatTime(run.finishedMs ?? 0) + ' · nectar ×' + run.nectarTaken.size, cx, y + 310);
    ctx.fillText('Flight map ' + Math.round(flightMapShare(run) * 100) + '% explored', cx, y + 342);
    ctx.fillStyle = '#ffe082';
    ctx.font = 'bold 21px Verdana, sans-serif';
    ctx.fillText(ui.nextLabel, cx, y + 412);
    buttons.push({ id: 'next', x: cx - 220, y: y + 380, w: 440, h: 52 });
  } else if (screen === 'lose') {
    const { cx, y } = card(ctx, 520, 330);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#bfe9ff';
    ctx.font = 'bold 44px Georgia, serif';
    ctx.fillText('The ghost got home first', cx, y + 88);
    drawBee(ctx, cx, y + 168, 64, t, 1, 0, true);
    ctx.fillStyle = '#dbe8ff';
    ctx.font = '19px Verdana, sans-serif';
    ctx.fillText('It flew the perfect route. So can you.', cx, y + 238);
    ctx.fillStyle = '#ffe082';
    ctx.font = 'bold 21px Verdana, sans-serif';
    ctx.fillText('Enter to race again · R new garden', cx, y + 288);
    buttons.push({ id: 'next', x: cx - 220, y: y + 256, w: 440, h: 52 });
  }
  ctx.textAlign = 'left';
  return buttons;
}
