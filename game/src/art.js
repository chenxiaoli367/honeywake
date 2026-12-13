// Honeywake's night-garden art, all drawn with canvas paths: no images, no
// fonts to load, nothing over the network. The expensive parts (hedges,
// floor, moonlit sky) render once to an offscreen static layer; glows are
// pre-rendered sprites. A frame is then one drawImage plus the living
// things, with no shadowBlur anywhere in the per-frame path.

import { LAYOUT } from './config.js';
import { cellXY } from './maze.js';
import { makeRng } from './rng.js';
import { pollenCount, pollenDone, ghostPosition } from './state.js';

/** Geometry of one garden on screen: cell size and maze origin. */
export function sceneGeometry(maze) {
  const cell = Math.floor(Math.min(LAYOUT.mazeW / maze.cols, LAYOUT.mazeH / maze.rows));
  const w = cell * maze.cols, h = cell * maze.rows;
  return {
    cell, w, h,
    ox: LAYOUT.mazeX + (LAYOUT.mazeW - w) / 2,
    oy: LAYOUT.mazeY + (LAYOUT.mazeH - h) / 2,
  };
}
export const cellCenter = (geo, maze, i) => {
  const { x, y } = cellXY(maze, i);
  return { x: geo.ox + (x + 0.5) * geo.cell, y: geo.oy + (y + 0.5) * geo.cell };
};
export function pixelToCell(geo, maze, px, py) {
  const x = Math.floor((px - geo.ox) / geo.cell);
  const y = Math.floor((py - geo.oy) / geo.cell);
  if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) return -1;
  return y * maze.cols + x;
}

// Pre-rendered radial glow sprites, one per colour, reused every frame.
const glowCache = new Map();
function glowSprite(colour) {
  if (!glowCache.has(colour)) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
    grad.addColorStop(0, colour);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    glowCache.set(colour, c);
  }
  return glowCache.get(colour);
}
export function drawGlow(ctx, x, y, radius, colour, alpha = 1) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(glowSprite(colour), x - radius, y - radius, radius * 2, radius * 2);
  ctx.restore();
}

/** The static night garden: sky, moon, moss floor and leafy hedge walls. */
export function renderStaticLayer(run, geo) {
  const { maze, garden } = run;
  const pal = garden.palette;
  const rng = makeRng(run.seed + ':art:' + garden.id);
  const layer = document.createElement('canvas');
  // Supersampled 2x so the follow camera's close-up stays crisp.
  layer.width = LAYOUT.width * 2;
  layer.height = LAYOUT.height * 2;
  const ctx = layer.getContext('2d');
  ctx.scale(2, 2);

  const sky = ctx.createLinearGradient(0, 0, 0, LAYOUT.height);
  sky.addColorStop(0, pal.sky);
  sky.addColorStop(1, pal.deep);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, LAYOUT.width, LAYOUT.height);

  // Stars and a crescent moon watching over the hedge tops — or, in the
  // dawn garden, a rising sun and no stars at all.
  for (let i = 0; i < (garden.dawn ? 0 : 160); i++) {
    ctx.fillStyle = `rgba(255,246,214,${rng.range(0.15, 0.8)})`;
    const r = rng.range(0.6, 1.9);
    ctx.beginPath();
    ctx.arc(rng.range(0, LAYOUT.width), rng.range(0, LAYOUT.height), r, 0, 7);
    ctx.fill();
  }
  drawGlow(ctx, 86, 74, garden.dawn ? 150 : 90,
    garden.dawn ? 'rgba(255,180,80,0.85)' : 'rgba(255,238,180,0.55)');
  ctx.fillStyle = garden.dawn ? '#fff3c4' : '#f7ead0';
  ctx.beginPath(); ctx.arc(86, 74, garden.dawn ? 38 : 28, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(210,190,150,0.55)';
  for (const [cx, cy, cr] of [[76, 66, 6], [96, 84, 4.5], [88, 58, 3.5]]) {
    ctx.beginPath(); ctx.arc(cx, cy, cr, 0, 7); ctx.fill();
  }

  // Moss floor: natural patches, grass, wildflowers and stones — seeded,
  // so the garden is the same every visit, framed by a stone edge.
  const { cell } = geo;
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  roundRect(ctx, geo.ox - 14, geo.oy - 14, geo.w + 28, geo.h + 28, 22); ctx.fill();
  ctx.fillStyle = pal.floorB;
  ctx.fillRect(geo.ox, geo.oy, geo.w, geo.h);
  ctx.globalAlpha = 0.38;
  ctx.fillStyle = pal.floorA;
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    if ((x + y) % 2) ctx.fillRect(geo.ox + x * cell, geo.oy + y * cell, cell + 1, cell + 1);
  }
  ctx.globalAlpha = 1;
  for (let i = 0; i < 26; i++) { // soft moonlit clearings
    drawGlow(ctx, geo.ox + rng.range(0, geo.w), geo.oy + rng.range(0, geo.h),
      rng.range(50, 130), 'rgba(190,225,190,0.10)');
  }
  // A diagonal moonbeam across the garden.
  ctx.save();
  ctx.beginPath(); ctx.rect(geo.ox, geo.oy, geo.w, geo.h); ctx.clip();
  const beam = ctx.createLinearGradient(geo.ox, geo.oy, geo.ox + geo.w, geo.oy + geo.h);
  beam.addColorStop(0, 'rgba(255,244,200,0.13)');
  beam.addColorStop(0.45, 'rgba(255,244,200,0.02)');
  beam.addColorStop(1, 'rgba(255,244,200,0.09)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(geo.ox + geo.w * 0.08, geo.oy);
  ctx.lineTo(geo.ox + geo.w * 0.42, geo.oy);
  ctx.lineTo(geo.ox + geo.w * 0.95, geo.oy + geo.h);
  ctx.lineTo(geo.ox + geo.w * 0.55, geo.oy + geo.h);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    const cx = geo.ox + (x + 0.5) * cell, cy = geo.oy + (y + 0.5) * cell;
    const roll = rng.next();
    if (roll < 0.52) { // grass tuft
      ctx.strokeStyle = 'rgba(140,220,150,0.5)';
      ctx.lineWidth = Math.max(1.2, cell * 0.035);
      ctx.lineCap = 'round';
      for (let b = -1; b <= 1; b++) {
        const bx = cx + rng.range(-cell * 0.3, cell * 0.3);
        const by = cy + rng.range(-cell * 0.25, cell * 0.35);
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.quadraticCurveTo(bx + b * cell * 0.08, by - cell * 0.22,
          bx + b * cell * 0.16, by - cell * 0.34);
        ctx.stroke();
      }
    } else if (roll < 0.68) { // wildflower cluster
      const colours = [pal.accent, '#ffd1e8', '#fff3c4', '#c9a7ff'];
      for (let f = 0; f < 4; f++) {
        ctx.fillStyle = colours[Math.floor(rng.next() * colours.length)];
        ctx.globalAlpha = rng.range(0.55, 0.95);
        ctx.beginPath();
        ctx.arc(cx + rng.range(-cell * 0.32, cell * 0.32),
          cy + rng.range(-cell * 0.32, cell * 0.32), Math.max(1.6, cell * 0.055), 0, 7);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    } else if (roll < 0.78) { // stepping stone
      ctx.fillStyle = 'rgba(170,180,200,0.35)';
      ctx.beginPath();
      ctx.ellipse(cx + rng.range(-cell * 0.2, cell * 0.2),
        cy + rng.range(-cell * 0.2, cell * 0.2),
        cell * rng.range(0.16, 0.26), cell * rng.range(0.10, 0.16),
        rng.range(0, 3), 0, 7);
      ctx.fill();
    }
  }

  drawHedges(ctx, run, geo, rng);
  return layer;
}

// Hedges are drawn per wall segment as layered leaf clusters: a dark body,
// mid-green puffs, bright tips, then the garden's signature plant on top.
function drawHedges(ctx, run, geo, rng) {
  const { maze, garden } = run;
  const pal = garden.palette;
  const { cell } = geo;
  const thick = Math.max(10, cell * 0.36);
  const segments = [];
  for (let y = 0; y < maze.rows; y++) for (let x = 0; x < maze.cols; x++) {
    const walls = maze.walls[y * maze.cols + x];
    if (walls & 1) segments.push([x, y, x + 1, y]);
    if (walls & 8) segments.push([x, y, x, y + 1]);
    if (y === maze.rows - 1 && (walls & 4)) segments.push([x, y + 1, x + 1, y + 1]);
    if (x === maze.cols - 1 && (walls & 2)) segments.push([x + 1, y, x + 1, y + 1]);
  }
  const point = (gx, gy) => [geo.ox + gx * cell, geo.oy + gy * cell];

  ctx.lineCap = 'round';
  for (const [pass, colour, width] of [
    [0, 'rgba(0,0,0,0.45)', thick + 7],
    [1, pal.hedgeLo, thick + 3],
    [2, pal.hedge, thick],
  ]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    for (const [x1, y1, x2, y2] of segments) {
      const [ax, ay] = point(x1, y1);
      const [bx, by] = point(x2, y2);
      ctx.moveTo(ax, ay + (pass === 0 ? 4 : 0));
      ctx.lineTo(bx, by + (pass === 0 ? 4 : 0));
    }
    ctx.stroke();
  }

  // Moonlit top edge on every hedge.
  ctx.strokeStyle = pal.hedgeHi;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = Math.max(2, thick * 0.22);
  ctx.beginPath();
  for (const [x1, y1, x2, y2] of segments) {
    const [ax, ay] = point(x1, y1);
    const [bx, by] = point(x2, y2);
    ctx.moveTo(ax, ay - thick * 0.30);
    ctx.lineTo(bx, by - thick * 0.30);
  }
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Leaf puffs along every segment, seeded so the garden is stable.
  for (const [x1, y1, x2, y2] of segments) {
    const puffs = Math.max(2, Math.round(cell / 15));
    for (let i = 0; i <= puffs; i++) {
      const t = i / puffs;
      const [px, py] = point(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t);
      const jx = px + rng.range(-thick * 0.22, thick * 0.22);
      const jy = py + rng.range(-thick * 0.22, thick * 0.22);
      const r = thick * rng.range(0.30, 0.46);
      ctx.fillStyle = rng.next() < 0.5 ? pal.hedge : pal.hedgeHi;
      ctx.globalAlpha = rng.range(0.32, 0.62);
      ctx.beginPath(); ctx.arc(jx, jy - r * 0.18, r, 0, 7); ctx.fill();
      ctx.globalAlpha = 1;
      if (rng.next() < 0.16) drawPlant(ctx, garden.plant, jx, jy - r * 0.5, cell, pal, rng);
    }
  }
}

// The signature plant that tells one garden from the next at a glance.
function drawPlant(ctx, plant, x, y, cell, pal, rng) {
  const s = cell * 0.09;
  if (plant === 'dewdrop') {
    ctx.fillStyle = 'rgba(180,225,255,0.9)';
    ctx.beginPath(); ctx.arc(x, y, s * 0.55, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.95)';
    ctx.beginPath(); ctx.arc(x - s * 0.18, y - s * 0.18, s * 0.2, 0, 7); ctx.fill();
  } else if (plant === 'clover') {
    ctx.fillStyle = '#7ed957';
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + rng.range(0, 1);
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * s * 0.55, y + Math.sin(a) * s * 0.55, s * 0.55, 0, 7);
      ctx.fill();
    }
  } else if (plant === 'violet' || plant === 'moonflower') {
    ctx.fillStyle = plant === 'violet' ? '#b388ff' : '#fdf6d8';
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * s * 0.7, y + Math.sin(a) * s * 0.7, s * 0.62, s * 0.4, a, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = '#ffd54f';
    ctx.beginPath(); ctx.arc(x, y, s * 0.42, 0, 7); ctx.fill();
  } else if (plant === 'dawnflower') {
    ctx.fillStyle = '#ff8a5c';
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(x + Math.cos(a) * s * 0.75, y + Math.sin(a) * s * 0.75, s * 0.66, s * 0.4, a, 0, 7);
      ctx.fill();
    }
    ctx.fillStyle = '#ffe082';
    ctx.beginPath(); ctx.arc(x, y, s * 0.45, 0, 7); ctx.fill();
  } else if (plant === 'ember') {
    drawGlow(ctx, x, y, s * 2.6, 'rgba(255,140,60,0.8)');
    ctx.fillStyle = '#ffb26b';
    ctx.beginPath(); ctx.arc(x, y, s * 0.5, 0, 7); ctx.fill();
  }
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** A glowing daisy whose pollen the bee must gather; dim once picked. */
export function drawFlower(ctx, x, y, cell, t, picked, accent) {
  const sway = Math.sin(t * 1.6 + x * 0.05) * cell * 0.03;
  ctx.strokeStyle = '#3f7d4a';
  ctx.lineWidth = Math.max(2, cell * 0.05);
  ctx.beginPath();
  ctx.moveTo(x, y + cell * 0.34);
  ctx.quadraticCurveTo(x + sway, y + cell * 0.1, x + sway, y - cell * 0.08);
  ctx.stroke();
  const fx = x + sway, fy = y - cell * 0.12;
  if (picked) {
    ctx.fillStyle = 'rgba(200,190,160,0.55)';
    ctx.beginPath(); ctx.arc(fx, fy, cell * 0.09, 0, 7); ctx.fill();
    return;
  }
  drawGlow(ctx, fx, fy, cell * 1.05, 'rgba(255,214,120,0.85)', 0.85 + 0.15 * Math.sin(t * 2.4 + x));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.sin(t + x) * 0.05;
    ctx.fillStyle = k % 2 ? '#fff7e0' : accent;
    ctx.beginPath();
    ctx.ellipse(fx + Math.cos(a) * cell * 0.22, fy + Math.sin(a) * cell * 0.22,
      cell * 0.21, cell * 0.11, a, 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#ffb300';
  ctx.beginPath(); ctx.arc(fx, fy, cell * 0.16, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffe082';
  ctx.beginPath(); ctx.arc(fx - cell * 0.04, fy - cell * 0.04, cell * 0.055, 0, 7); ctx.fill();
}

/** The hive at the exit: breathing ring, EXIT sign, locked until pollen. */
export function drawHive(ctx, x, y, cell, t, open) {
  const pulse = 1 + Math.sin(t * 2.6) * 0.07;
  drawGlow(ctx, x, y, cell * 1.45 * pulse,
    open ? 'rgba(255,190,60,0.95)' : 'rgba(255,190,60,0.55)');
  ctx.strokeStyle = open ? 'rgba(255,215,90,1)' : 'rgba(255,205,80,0.65)';
  ctx.lineWidth = 4;
  ctx.setLineDash([8, 6]);
  ctx.lineDashOffset = -t * 14;
  ctx.beginPath(); ctx.arc(x, y, cell * 0.60 * pulse, 0, 7); ctx.stroke();
  ctx.setLineDash([]);
  // Stacked golden bands, widest in the middle, dark outline to read small.
  const bands = [0.36, 0.48, 0.53, 0.46, 0.33];
  bands.forEach((half, i) => {
    ctx.fillStyle = i % 2 ? '#e8a020' : '#f6bc3c';
    roundRect(ctx, x - cell * half, y - cell * 0.40 + i * cell * 0.185,
      cell * half * 2, cell * 0.20, cell * 0.09);
    ctx.fill();
    ctx.strokeStyle = 'rgba(93,58,8,0.8)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  });
  ctx.fillStyle = '#5d3a08';
  ctx.beginPath();
  ctx.ellipse(x, y + cell * 0.20, cell * 0.13, cell * 0.17, 0, 0, 7);
  ctx.fill();
  // EXIT sign on a little plank above the hive.
  ctx.fillStyle = '#3a2a12';
  roundRect(ctx, x - cell * 0.52, y - cell * 0.92, cell * 1.04, cell * 0.42, 7); ctx.fill();
  ctx.strokeStyle = '#ffd54f'; ctx.lineWidth = 2.2; ctx.stroke();
  ctx.fillStyle = '#ffe9a3';
  ctx.font = `bold ${Math.max(13, cell * 0.33)}px Georgia, serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', x, y - cell * 0.70);
}

/** A violet jump ring: press Space on it to hop to its partner. */
function drawRing(ctx, x, y, cell, t) {
  drawGlow(ctx, x, y, cell * 0.8, 'rgba(170,110,255,0.7)');
  ctx.strokeStyle = '#c39bff';
  ctx.lineWidth = Math.max(3, cell * 0.07);
  ctx.setLineDash([cell * 0.22, cell * 0.13]);
  ctx.lineDashOffset = t * 26;
  ctx.beginPath();
  ctx.ellipse(x, y, cell * 0.34, cell * 0.24, 0, 0, 7);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#e6d4ff';
  ctx.font = `bold ${Math.max(10, cell * 0.22)}px Georgia, serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('SPACE', x, y + cell * 0.42);
}

/** Starlight nectar: optional, sparkling, worth a combo. */
function drawNectar(ctx, x, y, cell, t) {
  const bob = Math.sin(t * 2.2 + x * 0.11) * cell * 0.05;
  drawGlow(ctx, x, y + bob, cell * 0.55, 'rgba(140,220,255,0.8)');
  ctx.fillStyle = '#dff4ff';
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(t * 0.9 + x);
  const r = cell * 0.17;
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const rad = k % 2 ? r * 0.38 : r;
    const a = (k / 8) * Math.PI * 2;
    ctx[k ? 'lineTo' : 'moveTo'](Math.cos(a) * rad, Math.sin(a) * rad);
  }
  ctx.closePath(); ctx.fill();
  ctx.restore();
}

/** The bee herself, big enough to read at thumbnail size. */
export function drawBee(ctx, x, y, cell, t, facing, pollen, ghost = false) {
  const bob = Math.sin(t * 5.2) * cell * 0.045;
  const s = cell * 1.02;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.scale(facing, 1);
  if (ghost) ctx.globalAlpha = 0.82;
  drawGlow(ctx, 0, 0, s * (ghost ? 1.05 : 1.5), ghost ? 'rgba(140,220,255,0.55)' : 'rgba(255,210,90,0.75)');
  // Wings, flapping fast enough to blur.
  const flap = Math.sin(t * 42) * 0.55;
  ctx.fillStyle = ghost ? 'rgba(200,240,255,0.75)' : 'rgba(235,248,255,0.8)';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(-s * 0.05, -s * 0.34);
    ctx.rotate(side * (0.65 + flap * 0.4));
    ctx.beginPath();
    ctx.ellipse(side * s * 0.34, 0, s * 0.42, s * 0.17, 0, 0, 7);
    ctx.fill();
    ctx.restore();
  }
  // Striped body.
  const body = ctx.createLinearGradient(0, -s * 0.42, 0, s * 0.42);
  body.addColorStop(0, ghost ? '#bfe9ff' : '#ffe082');
  body.addColorStop(0.55, ghost ? '#7fc7e8' : '#ffca28');
  body.addColorStop(1, ghost ? '#4d93b8' : '#f39c12');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.58, s * 0.42, 0, 0, 7);
  ctx.fill();
  ctx.strokeStyle = ghost ? 'rgba(190,235,255,0.95)' : 'rgba(58,42,18,0.85)';
  ctx.lineWidth = Math.max(2, s * 0.045);
  ctx.stroke();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = ghost ? 'rgba(12,45,75,0.92)' : '#3a2a12';
  for (const bx of [-0.34, -0.05, 0.24]) {
    ctx.beginPath();
    ctx.ellipse(s * bx, 0, s * 0.10, s * 0.46, 0.12, 0, 7);
    ctx.fill();
  }
  ctx.restore();
  // Head, eye, smile, antennae.
  ctx.fillStyle = ghost ? '#dff4ff' : '#fff3c4';
  ctx.beginPath(); ctx.arc(s * 0.52, -s * 0.06, s * 0.30, 0, 7); ctx.fill();
  ctx.fillStyle = '#2b1d08';
  ctx.beginPath(); ctx.arc(s * 0.62, -s * 0.13, s * 0.075, 0, 7); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(s * 0.645, -s * 0.16, s * 0.028, 0, 7); ctx.fill();
  ctx.strokeStyle = '#2b1d08';
  ctx.lineWidth = Math.max(1.6, s * 0.035);
  ctx.beginPath(); ctx.arc(s * 0.58, s * 0.02, s * 0.11, 0.25, 1.5); ctx.stroke();
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(s * 0.48, -s * 0.30);
    ctx.quadraticCurveTo(s * (0.55 + side * 0.12), -s * 0.58, s * (0.68 + side * 0.18), -s * 0.62);
    ctx.stroke();
    ctx.fillStyle = '#ffb300';
    ctx.beginPath(); ctx.arc(s * (0.68 + side * 0.18), -s * 0.62, s * 0.055, 0, 7); ctx.fill();
  }
  // Pollen basket: one golden dot per flower gathered.
  for (let i = 0; i < pollen; i++) {
    ctx.fillStyle = '#ffecb3';
    ctx.beginPath();
    ctx.arc(-s * 0.18 + i * s * 0.16, s * 0.40, s * 0.07, 0, 7);
    ctx.fill();
  }
  ctx.restore();
}

/** Soft mist: fog everywhere except a breathing clearing around the bee. */
function drawMist(ctx, run, geo, beeXY, t) {
  const fog = document.createElement('canvas');
  fog.width = geo.w; fog.height = geo.h;
  const f = fog.getContext('2d');
  f.fillStyle = 'rgba(46,62,104,0.64)';
  f.fillRect(0, 0, geo.w, geo.h);
  f.globalCompositeOperation = 'destination-out';
  // Explored cells keep a faint memory through the mist.
  for (const cell of run.visited) {
    const c = cellCenter(geo, run.maze, cell);
    const g = f.createRadialGradient(c.x - geo.ox, c.y - geo.oy, 2,
      c.x - geo.ox, c.y - geo.oy, geo.cell * 0.95);
    g.addColorStop(0, 'rgba(0,0,0,0.8)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    f.fillStyle = g;
    f.fillRect(c.x - geo.ox - geo.cell, c.y - geo.oy - geo.cell, geo.cell * 2, geo.cell * 2);
  }
  const radius = geo.cell * run.mode.fog * (1 + Math.sin(t * 0.8) * 0.04);
  const g = f.createRadialGradient(beeXY.x - geo.ox, beeXY.y - geo.oy, geo.cell * 0.4,
    beeXY.x - geo.ox, beeXY.y - geo.oy, radius);
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(0.65, 'rgba(0,0,0,0.92)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  f.fillStyle = g;
  f.fillRect(0, 0, geo.w, geo.h);
  ctx.drawImage(fog, geo.ox, geo.oy);
  // Drifting wisps over the clearing edge.
  for (let i = 0; i < 7; i++) {
    const wx = geo.ox + ((i * 173 + t * 14) % geo.w);
    const wy = geo.oy + ((i * 211) % geo.h);
    drawGlow(ctx, wx, wy, geo.cell * 1.7, 'rgba(190,205,235,0.30)');
  }
}

/** The moon key: a glowing crescent key, labelled so its job is obvious. */
export function drawKey(ctx, x, y, cell, t) {
  const bob = Math.sin(t * 2.8) * cell * 0.05;
  drawGlow(ctx, x, y + bob, cell * 0.95, 'rgba(190,225,255,0.9)');
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.rotate(-0.6);
  ctx.strokeStyle = '#ffe9a3';
  ctx.lineWidth = Math.max(3, cell * 0.09);
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(-cell * 0.18, 0, cell * 0.20, 0.7, 5.6); ctx.stroke(); // crescent bow
  ctx.beginPath();
  ctx.moveTo(cell * 0.02, 0); ctx.lineTo(cell * 0.38, 0);
  ctx.moveTo(cell * 0.26, 0); ctx.lineTo(cell * 0.26, cell * 0.16);
  ctx.moveTo(cell * 0.38, 0); ctx.lineTo(cell * 0.38, cell * 0.20);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#dff2ff';
  ctx.font = `bold ${Math.max(11, cell * 0.26)}px Verdana, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('KEY', x, y + cell * 0.52);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

/** The vine gate: a leafy arch with a golden padlock, or parted when open. */
export function drawGate(ctx, x, y, cell, t, open) {
  drawGlow(ctx, x, y, cell * 0.8, open ? 'rgba(160,255,190,0.5)' : 'rgba(120,220,150,0.65)');
  ctx.strokeStyle = '#2e7d46';
  ctx.lineWidth = Math.max(4, cell * 0.13);
  ctx.lineCap = 'round';
  const spread = open ? cell * 0.46 : cell * 0.34;
  ctx.beginPath();
  ctx.moveTo(x - spread, y + cell * 0.48);
  ctx.quadraticCurveTo(x - spread, y - cell * 0.42, x, y - cell * 0.42);
  ctx.quadraticCurveTo(x + spread, y - cell * 0.42, x + spread, y + cell * 0.48);
  ctx.stroke();
  if (!open) {
    ctx.strokeStyle = 'rgba(46,125,70,0.9)';
    ctx.lineWidth = Math.max(3, cell * 0.08);
    for (const dx of [-0.18, 0, 0.18]) {
      ctx.beginPath();
      ctx.moveTo(x + cell * dx, y - cell * 0.38);
      ctx.quadraticCurveTo(x + cell * (dx + 0.08), y, x + cell * dx, y + cell * 0.44);
      ctx.stroke();
    }
    // Golden padlock at the centre.
    ctx.fillStyle = '#f6bc3c';
    roundRect(ctx, x - cell * 0.16, y - cell * 0.02, cell * 0.32, cell * 0.30, 4); ctx.fill();
    ctx.strokeStyle = '#8a5a10'; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y - cell * 0.02, cell * 0.11, Math.PI, 0); ctx.stroke();
    ctx.fillStyle = '#5d3a08';
    ctx.beginPath(); ctx.arc(x, y + cell * 0.12, cell * 0.045, 0, 7); ctx.fill();
  }
  ctx.fillStyle = '#c9ffd9';
  ctx.font = `bold ${Math.max(10, cell * 0.24)}px Verdana, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(open ? 'OPEN' : 'GATE', x, y - cell * 0.58);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

/** A warden wasp on her beat: orange, striped, stinger out, clearly trouble. */
export function drawWarden(ctx, x, y, cell, t) {
  const s = cell * 0.96;
  drawGlow(ctx, x, y, cell * 0.8, 'rgba(255,120,60,0.55)');
  ctx.save();
  ctx.translate(x, y + Math.sin(t * 6 + x) * cell * 0.04);
  const flap = Math.sin(t * 34) * 0.5;
  ctx.fillStyle = 'rgba(230,240,255,0.75)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(side * s * 0.16, -s * 0.34, s * 0.30, s * 0.13,
      side * (0.7 + flap * 0.4), 0, 7);
    ctx.fill();
  }
  ctx.fillStyle = '#ff8f1f';
  ctx.beginPath(); ctx.ellipse(0, 0, s * 0.52, s * 0.36, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(70,30,0,0.9)';
  ctx.lineWidth = Math.max(2, s * 0.05); ctx.stroke();
  ctx.fillStyle = '#26221e';
  for (const dx of [-0.28, -0.02, 0.24]) {
    ctx.beginPath();
    ctx.ellipse(s * dx, 0, s * 0.09, s * 0.34, 0.15, 0, 7);
    ctx.fill();
  }
  // Stinger and angry head.
  ctx.fillStyle = '#26221e';
  ctx.beginPath();
  ctx.moveTo(-s * 0.50, 0); ctx.lineTo(-s * 0.78, s * 0.07); ctx.lineTo(-s * 0.50, s * 0.14);
  ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.arc(s * 0.48, -s * 0.05, s * 0.24, 0, 7); ctx.fill();
  ctx.strokeStyle = '#ffd54f'; ctx.lineWidth = Math.max(2, s * 0.05);
  ctx.beginPath();
  ctx.moveTo(s * 0.36, -s * 0.22); ctx.lineTo(s * 0.56, -s * 0.12);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#ffb37a';
  ctx.font = `bold ${Math.max(10, cell * 0.24)}px Verdana, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('WARDEN', x, y - cell * 0.62);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
}

/** One full frame of the garden (the panel is hud.js's job). */
export function drawGarden(ctx, run, geoIn, staticLayer, t, beePixelIn, particles, view = null) {
  // imagegen Greek backdrop behind the top-down garden.
  const backdrop = window.__honeywakeBackdrops?.[run.garden.dawn ? 'dawn' : 'night'];
  if (backdrop) ctx.drawImage(backdrop, 0, 0, LAYOUT.panelX, LAYOUT.height);
  const { maze, garden } = run;
  // Follow camera: view {zoom, focusX, focusY} in full-map pixels. The
  // static layer is supersampled, so the close-up crop stays crisp, and
  // every dynamic thing is drawn through the same transform.
  let geo = geoIn, beePixel = beePixelIn;
  const zoom = view?.zoom ?? 1;
  if (zoom > 1) {
    const cx = LAYOUT.mazeX + LAYOUT.mazeW / 2, cy = LAYOUT.height / 2;
    const map = (px, py) => ({
      x: cx + (px - view.focusX) * zoom,
      y: cy + (py - view.focusY) * zoom,
    });
    const origin = map(geoIn.ox, geoIn.oy);
    geo = { cell: geoIn.cell * zoom, w: geoIn.w * zoom, h: geoIn.h * zoom,
      ox: origin.x, oy: origin.y };
    beePixel = map(beePixelIn.x, beePixelIn.y);
    particles = particles.map((p) => ({ ...p, ...map(p.x, p.y), r: p.r * zoom }));
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, LAYOUT.panelX - 12, LAYOUT.height);
    ctx.clip();
    ctx.drawImage(staticLayer,
      (view.focusX - cx / zoom) * 2, (view.focusY - cy / zoom) * 2,
      LAYOUT.width / zoom * 2, LAYOUT.height / zoom * 2,
      0, 0, LAYOUT.width, LAYOUT.height);
  } else {
    ctx.drawImage(staticLayer, 0, 0, LAYOUT.width, LAYOUT.height);
  }

  // The golden thread: a faint trace of everywhere flown, with the last
  // stretch bright — a trail, not a leaked solution.
  if (run.route.length > 1) {
    const trace = (cells, style, width, dash) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      cells.forEach((cell, i) => {
        const c = cellCenter(geo, maze, cell);
        // A ring hop teleports: break the thread instead of streaking.
        const prev = i > 0 ? cellXY(maze, cells[i - 1]) : null;
        const here = cellXY(maze, cell);
        const hop = prev && Math.abs(prev.x - here.x) + Math.abs(prev.y - here.y) > 1;
        if (i === 0 || hop) ctx.moveTo(c.x, c.y); else ctx.lineTo(c.x, c.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    };
    trace(run.route, 'rgba(255,205,80,0.16)', Math.max(2, geo.cell * 0.06),
      [0.1, Math.max(7, geo.cell * 0.26)]);
    trace(run.route.slice(-42), 'rgba(255,215,95,0.95)',
      Math.max(3.5, geo.cell * 0.11), [0.1, Math.max(8, geo.cell * 0.30)]);
  }

  // Hint: the next steps of the optimal route, as fading violet footprints.
  run.hint.forEach((cell, i) => {
    const c = cellCenter(geo, maze, cell);
    const fade = 1 - i / Math.max(1, run.hint.length);
    drawGlow(ctx, c.x, c.y, geo.cell * 0.6, 'rgba(190,140,255,0.85)', fade);
    ctx.fillStyle = `rgba(230,210,255,${0.45 + fade * 0.55})`;
    ctx.beginPath();
    ctx.arc(c.x, c.y, geo.cell * (0.10 + 0.05 * Math.sin(t * 4 - i)), 0, 7);
    ctx.fill();
  });

  for (const cell of maze.nectar) {
    if (run.nectarTaken.has(cell)) continue;
    const c = cellCenter(geo, maze, cell);
    drawNectar(ctx, c.x, c.y, geo.cell, t);
  }
  maze.flowers.forEach((cell, i) => {
    const c = cellCenter(geo, maze, cell);
    drawFlower(ctx, c.x, c.y, geo.cell, t, Boolean(run.pollenMask & (1 << i)), garden.palette.accent);
  });
  for (const cell of maze.rings) {
    const c = cellCenter(geo, maze, cell);
    drawRing(ctx, c.x, c.y, geo.cell, t);
  }
  if (maze.key >= 0 && !run.hasKey) {
    const c = cellCenter(geo, maze, maze.key);
    drawKey(ctx, c.x, c.y, geo.cell * 1.18, t);
  }
  if (maze.gate >= 0) {
    const c = cellCenter(geo, maze, maze.gate);
    drawGate(ctx, c.x, c.y, geo.cell * 1.15, t, run.hasKey);
  }
  // Warden beats as faint red dotted patrol lines, wasps on top.
  for (const w of run.wardens) {
    ctx.strokeStyle = 'rgba(255,110,70,0.5)';
    ctx.lineWidth = Math.max(2.5, geo.cell * 0.07);
    ctx.setLineDash([0.1, Math.max(7, geo.cell * 0.26)]);
    ctx.lineCap = 'round';
    ctx.beginPath();
    w.path.forEach((cell, i) => {
      const c = cellCenter(geo, maze, cell);
      if (i === 0) ctx.moveTo(c.x, c.y); else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    const c = cellCenter(geo, maze, w.path[w.at]);
    drawWarden(ctx, c.x, c.y, geo.cell, t);
  }
  const exitC = cellCenter(geo, maze, maze.exit);
  drawHive(ctx, exitC.x, exitC.y, geo.cell, t, pollenDone(run));

  if (run.mode.ghost && run.startedAt !== null) {
    // The ghost's trail along the perfect route, then the ghost herself,
    // drawn larger than life so the race reads at a glance.
    const upto = Math.floor(run.ghostAt);
    for (let i = Math.max(0, upto - 26); i <= upto; i++) {
      const c = cellCenter(geo, maze, run.optimalPath[i]);
      const fade = 1 - (upto - i) / 27;
      ctx.fillStyle = `rgba(150,225,255,${0.15 + fade * 0.6})`;
      ctx.beginPath();
      ctx.arc(c.x, c.y, Math.max(2.5, geo.cell * 0.09 * fade), 0, 7);
      ctx.fill();
    }
    const g = ghostPosition(run);
    const gx = geo.ox + (g.x + 0.5) * geo.cell, gy = geo.oy + (g.y + 0.5) * geo.cell;
    drawBee(ctx, gx, gy, geo.cell * 1.3, t, 1, 0, true);
    ctx.fillStyle = '#dff4ff';
    ctx.font = `bold ${Math.max(12, geo.cell * 0.3)}px Verdana, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('GHOST', gx, gy - geo.cell * 0.72);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  }
  drawBee(ctx, beePixel.x, beePixel.y, geo.cell, t, run.facing, pollenCount(run));

  if (run.mode.fog) {
    drawMist(ctx, run, geo, beePixel, t);
    // Hive light and daisy glow pierce the mist: the way home stays findable.
    drawGlow(ctx, exitC.x, exitC.y, geo.cell * 1.3, 'rgba(255,195,70,0.9)');
    ctx.fillStyle = '#ffe9a3';
    ctx.font = `bold ${Math.max(13, geo.cell * 0.33)}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('EXIT', exitC.x, exitC.y - geo.cell * 0.70);
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    maze.flowers.forEach((cell, i) => {
      if (run.pollenMask & (1 << i)) return;
      const c = cellCenter(geo, maze, cell);
      drawGlow(ctx, c.x, c.y, geo.cell * 0.8, 'rgba(255,214,120,0.85)');
    });
  }

  // Fireflies and event particles float above everything in the garden.
  for (let i = 0; i < 26; i++) {
    const fx = geo.ox + ((i * 137.5 + Math.sin(t * 0.4 + i) * 30 + geo.w) % geo.w);
    const fy = geo.oy + ((i * 89.3 + Math.cos(t * 0.33 + i * 1.7) * 24 + geo.h) % geo.h);
    drawGlow(ctx, fx, fy, 9, 'rgba(255,240,160,0.8)', 0.35 + 0.3 * Math.sin(t * 1.8 + i * 2.1));
  }
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life);
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (zoom > 1) ctx.restore();
}
