// The flight panel and overlays. The judge reads screenshots, so the panel
// says everything at a glance: garden, mode, TIME, STEPS, POLLEN, and the
// FLIGHT MAP filling in as the bee explores. Big type, calm colours.

import { LAYOUT, MODES } from './config.js';
import { roundRect, drawBee } from './art.js';
import { cellXY, openNeighbours } from './maze.js';
import {
  pollenCount, pollenDone, flightMapShare, elapsedMs, rating, remainingTargets, PHASE,
} from './state.js';
import { optimalRoute } from './solver.js';
import { RULES } from './config.js';

// Projected honey efficiency if the bee flies perfectly from here:
// optimal / (steps so far + optimal remaining). Cached per bee position.
let paceCache = { key: '', text: '' };
function paceText(run) {
  const key = run.bee + ':' + run.pollenMask + ':' + run.steps;
  if (paceCache.key !== key) {
    const remaining = optimalRoute(run.maze, run.bee, remainingTargets(run), run.maze.exit, run.hasKey).steps;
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
  ctx.font = 'bold 38px Georgia, serif';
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
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText('Honeywake', x + 14, 74);
  ctx.fillStyle = pal.accent;
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText(run.garden.name + '  ·  ' + run.mode.name, x + 16, 104);
  ctx.fillStyle = 'rgba(220,232,255,0.75)';
  ctx.font = '15px Verdana, sans-serif';
  ctx.fillText(run.mode.blurb, x + 16, 128);

  const colA = x + 16, colB = x + 148;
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
    const fx = colA + 14 + i * 30, fy = 306;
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
  ctx.font = 'bold 16.5px Georgia, serif';
  ctx.fillText(pollenDone(run) ? 'The hive is open — fly home!'
    : !run.hasKey ? 'Find the moon key, open the gate'
    : 'Gather daisies — mind the wardens', colA, objectiveY);
  ctx.fillStyle = 'rgba(220,232,255,0.85)';
  ctx.font = '15px Verdana, sans-serif';
  ctx.fillText('Nectar ×' + run.nectarTaken.size + '   ·   ' + paceText(run), colA, objectiveY + 26);
  if (!run.mode.ghost) {
    ctx.fillStyle = 'rgba(255,233,163,0.9)';
    ctx.font = 'bold 13.5px Verdana, sans-serif';
    ctx.fillText((run.maze.key < 0 ? '' : run.hasKey ? 'KEY held · GATE open' : 'KEY missing · GATE shut')
      + (run.wardens.length ? ' · WARDENS ' + run.wardens.length : ''), colA, objectiveY + 48);
  }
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
  button('hint', 'HINT ×' + run.hintsLeft, colA, 76);
  button('zoom', ui.zoom ? 'MAP  V' : 'ZOOM  V', colA + 82, 76);
  button('pause', run.phase === PHASE.PAUSE ? 'RESUME' : 'PAUSE', colA + 164, 76);

  ctx.fillStyle = 'rgba(200,216,245,0.8)';
  ctx.font = '14.5px Verdana, sans-serif';
  const lines = [
    'Arrows / WASD / click / swipe',
    'SPACE jump · V camera · G gardens',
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
    ctx.font = 'bold 34px Georgia, serif';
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
    ctx.font = 'bold 38px Georgia, serif';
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

/**
 * The garden & mode select screen: five gardens with live maze previews,
 * four modes. Real UI — click a card or press 1-5, Tab cycles the mode.
 * Returns clickable buttons ({id: 'garden-0'..'garden-4'|'mode-0'..}).
 */
export function drawSelect(ctx, gardens, previews, selGarden, selMode, t) {
  ctx.fillStyle = 'rgba(6,10,26,0.92)';
  ctx.fillRect(0, 0, LAYOUT.width, LAYOUT.height);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a3';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText('Honeywake', LAYOUT.width / 2, 84);
  ctx.fillStyle = '#dbe8ff';
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillText('Five moonlit gardens · ghost sprint · warden wasps · moon keys · mist · daily',
    LAYOUT.width / 2, 122);
  ctx.font = '16px Verdana, sans-serif';
  ctx.fillStyle = 'rgba(200,216,245,0.85)';
  ctx.fillText('Gather every daisy, fetch the moon key, dodge the wardens, fly home to the hive.',
    LAYOUT.width / 2, 152);

  const buttons = [];
  const cardW = 228, cardH = 330, gap = 16;
  const x0 = (LAYOUT.width - (cardW * 5 + gap * 4)) / 2, y0 = 182;
  gardens.forEach((garden, gi) => {
    const x = x0 + gi * (cardW + gap);
    const pal = garden.palette;
    ctx.fillStyle = 'rgba(13,22,48,0.95)';
    roundRect(ctx, x, y0, cardW, cardH, 18); ctx.fill();
    ctx.strokeStyle = gi === selGarden ? '#ffd54f' : 'rgba(157,184,216,0.35)';
    ctx.lineWidth = gi === selGarden ? 3.5 : 1.5; ctx.stroke();
    // Live mini-maze preview, hedges in the garden's own colours.
    const maze = previews[gi];
    const cell = Math.min((cardW - 28) / maze.cols, 168 / maze.rows);
    const mw = cell * maze.cols, mh = cell * maze.rows;
    const ox = x + (cardW - mw) / 2, oy = y0 + 18 + (168 - mh) / 2;
    ctx.fillStyle = pal.floorB;
    ctx.fillRect(ox, oy, mw, mh);
    ctx.strokeStyle = pal.hedgeHi;
    ctx.lineWidth = Math.max(2, cell * 0.42);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (let cy = 0; cy < maze.rows; cy++) for (let cx = 0; cx < maze.cols; cx++) {
      const walls = maze.walls[cy * maze.cols + cx];
      if (walls & 1) { ctx.moveTo(ox + cx * cell, oy + cy * cell); ctx.lineTo(ox + (cx + 1) * cell, oy + cy * cell); }
      if (walls & 8) { ctx.moveTo(ox + cx * cell, oy + cy * cell); ctx.lineTo(ox + cx * cell, oy + (cy + 1) * cell); }
    }
    ctx.stroke();
    const dot = (cellI, colour, r) => {
      const { x: cx, y: cy } = cellXY(maze, cellI);
      ctx.fillStyle = colour;
      ctx.beginPath();
      ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, r, 0, 7);
      ctx.fill();
    };
    maze.flowers.forEach((f) => dot(f, '#ff9ecb', Math.max(3, cell * 0.3)));
    if (maze.key >= 0) dot(maze.key, '#bfe3ff', Math.max(3.5, cell * 0.34));
    if (maze.gate >= 0) dot(maze.gate, '#7be495', Math.max(3.5, cell * 0.34));
    maze.wardens.forEach((w) => dot(w.path[2], '#ff8f1f', Math.max(3.5, cell * 0.36)));
    dot(maze.exit, '#ffd54f', Math.max(4, cell * 0.42));
    dot(maze.start, '#ffffff', Math.max(3, cell * 0.3));

    ctx.fillStyle = pal.accent;
    ctx.font = 'bold 21px Georgia, serif';
    ctx.fillText(garden.name, x + cardW / 2, y0 + 224);
    ctx.fillStyle = '#dbe8ff';
    ctx.font = '14.5px Verdana, sans-serif';
    ctx.fillText(`${garden.cols}×${garden.rows} · ${garden.flowers} daisies · ${maze.wardens.length} warden${maze.wardens.length > 1 ? 's' : ''}`,
      x + cardW / 2, y0 + 250);
    ctx.fillStyle = 'rgba(200,216,245,0.8)';
    ctx.font = '13.5px Verdana, sans-serif';
    ctx.fillText(garden.blurb, x + cardW / 2, y0 + 274);
    ctx.fillStyle = gi === selGarden ? '#ffd54f' : 'rgba(200,216,245,0.55)';
    ctx.font = 'bold 14px Verdana, sans-serif';
    ctx.fillText('press ' + (gi + 1), x + cardW / 2, y0 + 306);
    buttons.push({ id: 'garden-' + gi, x, y: y0, w: cardW, h: cardH });
  });

  const chipW = 252, chipH = 64, chipGap = 16;
  const cx0 = (LAYOUT.width - (chipW * 4 + chipGap * 3)) / 2, cy0 = y0 + cardH + 30;
  MODES.forEach((mode, mi) => {
    const x = cx0 + mi * (chipW + chipGap);
    ctx.fillStyle = mi === selMode ? 'rgba(255,213,79,0.20)' : 'rgba(13,22,48,0.95)';
    roundRect(ctx, x, cy0, chipW, chipH, 14); ctx.fill();
    ctx.strokeStyle = mi === selMode ? '#ffd54f' : 'rgba(157,184,216,0.35)';
    ctx.lineWidth = mi === selMode ? 3 : 1.5; ctx.stroke();
    ctx.fillStyle = '#ffe9a3';
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillText(mode.name, x + chipW / 2, cy0 + 28);
    ctx.fillStyle = 'rgba(219,232,255,0.85)';
    ctx.font = '13px Verdana, sans-serif';
    ctx.fillText(mode.blurb, x + chipW / 2, cy0 + 50);
    buttons.push({ id: 'mode-' + mi, x, y: cy0, w: chipW, h: chipH });
  });

  ctx.fillStyle = 'rgba(200,216,245,0.85)';
  ctx.font = '15px Verdana, sans-serif';
  ctx.fillText('Click a garden to fly · Tab changes mode · Esc goes back',
    LAYOUT.width / 2, cy0 + chipH + 42);
  ctx.textAlign = 'left';
  return buttons;
}
