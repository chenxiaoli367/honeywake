// Isometric 3D renderer: the maze as a real projected scene.
//
// Grid coordinates (gx, gy) project to screen with the classic 2:1
// isometric transform. Hedge walls are extruded boxes with three lit
// faces (top, south-west, south-east), floors are diamonds, and every
// drawable is depth-sorted by (gx + gy) so nearer hedges occlude what
// stands behind them. Entities are billboards standing on the floor
// with ground shadows. The top-down renderer in art.js remains one
// keypress away (T); the flight map in the panel stays top-down so
// routes remain readable in either view.

import { LAYOUT } from './config.js';
import { cellXY } from './maze.js';
const WALL = { N: 1, E: 2, S: 4, W: 8 }; // maze.js DIRS wall bits
import { pollenCount, pollenDone } from './state.js';
import { drawBee, drawWarden, drawHive, drawFlower, drawKey, drawGate, drawGlow } from './art.js';

/** Projection parameters fitting the whole maze into the garden area. */
export function isoGeometry(maze) {
  // True isometric projection (45 degree azimuth, 35.264 degree
  // elevation): sqrt(3):1 diamonds, z straight up. Tile width scales
  // with garden size so the footprint fills the frame at any size.
  const sum = maze.cols + maze.rows;
  const tw = Math.min(72,
    2 * (LAYOUT.mazeW - 44) / sum,
    2 * Math.sqrt(3) * (LAYOUT.mazeH - 150) / sum);
  const th = tw / Math.sqrt(3);
  const zu = tw / Math.sqrt(6); // one world unit of height, in pixels
  return {
    tw, th, zu, wallH: 1.05 * zu, cell: tw,
    ox: LAYOUT.mazeX + LAYOUT.mazeW / 2 - (maze.cols - maze.rows) * tw / 4 - 30,
    oy: LAYOUT.mazeY + LAYOUT.mazeH / 2 - sum * th / 4 + 26,
  };
}

// Blender-rendered entity billboards (tools/blender-sprites.py).
// Canvas painters remain the fallback until an image has loaded.
export const SPRITES = {};
export function loadSprites() {
  return Promise.all(['bee', 'warden', 'hive', 'flower', 'key', 'gate', 'backdrop-dawn', 'backdrop-night', 'tex-hedge', 'tex-marble', 'hedge'].map((name) =>
    new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        SPRITES[name] = img;
        if (name.startsWith('backdrop')) {
          window.__honeywakeBackdrops = window.__honeywakeBackdrops || {};
          window.__honeywakeBackdrops[name.endsWith('dawn') ? 'dawn' : 'night'] = img;
        }
        resolve();
      };
      img.onerror = () => resolve();
      img.src = 'sprites/' + name + (name.startsWith('backdrop') ? '.jpg' : '.png');
    })));
}
function sprite(ctx, name, x, y, size) {
  const img = SPRITES[name];
  if (!img) return false;
  ctx.drawImage(img, x - size / 2, y - size * 0.72, size, size);
  return true;
}

const proj = (g, gx, gy) => ({
  x: g.ox + (gx - gy) * g.tw / 2,
  y: g.oy + (gx + gy) * g.th / 2,
});

let patterns = {};
function texPattern(ctx, name) {
  if (!SPRITES[name]) return null;
  if (!patterns[name]) {
    patterns[name] = ctx.createPattern(SPRITES[name], 'repeat');
    patterns[name].setTransform(new DOMMatrix().scale(0.55));
  }
  return patterns[name];
}
function polyTex(ctx, points, name, tint) {
  const pat = texPattern(ctx, name);
  if (!pat) { poly(ctx, points, tint); return; }
  ctx.save();
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fillStyle = pat;
  ctx.fill();
  ctx.fillStyle = tint;
  ctx.fill();
  ctx.restore();
}

function poly(ctx, points, fill) {
  ctx.fillStyle = fill;
  ctx.beginPath();
  points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.closePath();
  ctx.fill();
}

const lift = (p, h) => ({ x: p.x, y: p.y - h });

/**
 * One hedge wall as an extruded box along a grid edge. `a` and `b` are
 * the edge endpoints in grid space; the box is thickened toward the
 * cell it belongs to (nx, ny is that inward normal, in grid units).
 * Light comes from the upper left: top brightest, south-east face
 * mid, south-west face darkest.
 */
function drawWallBox(ctx, g, pal, a, b, nx, ny, depth01 = 0.5) {
  const t = 0.30; // wall thickness in grid units
  const a2 = { gx: a.gx + nx * t, gy: a.gy + ny * t };
  const b2 = { gx: b.gx + nx * t, gy: b.gy + ny * t };
  const A = proj(g, a.gx, a.gy), B = proj(g, b.gx, b.gy);
  const A2 = proj(g, a2.gx, a2.gy), B2 = proj(g, b2.gx, b2.gy);
  const h = g.wallH;
  // Side faces first, then the lit top (Astra 3D pass: AO at bases,
  // seeded leaf microtexture, rim light, atmospheric depth fog).
  poly(ctx, [A, B, lift(B, h), lift(A, h)], '#173d1e');
  poly(ctx, [B, B2, lift(B2, h), lift(B, h)], '#1e5228');
  poly(ctx, [A2, A, lift(A, h), lift(A2, h)], '#1e5228');
  const ao = ctx.createLinearGradient(0, A.y - h, 0, Math.max(A.y, B.y));
  ao.addColorStop(0.55, 'rgba(12,26,10,0)');
  ao.addColorStop(1, 'rgba(12,26,10,0.42)');
  ctx.fillStyle = ao;
  ctx.beginPath();
  ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y);
  ctx.lineTo(lift(B, h).x, lift(B, h).y); ctx.lineTo(lift(A, h).x, lift(A, h).y);
  ctx.closePath(); ctx.fill();
  const top = [lift(A, h), lift(B, h), lift(B2, h), lift(A2, h)];
  poly(ctx, top, '#2c6b34');
  // Seeded leaf clusters clipped to the top face.
  ctx.save();
  ctx.beginPath();
  top.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
  ctx.closePath(); ctx.clip();
  let seed = ((a.gx * 73856093) ^ (a.gy * 19349663) ^ (b.gx * 83492791)) >>> 0;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const cx = (top[0].x + top[2].x) / 2, cy = (top[0].y + top[2].y) / 2;
  for (let k = 0; k < 26; k++) {
    const px = cx + (rnd() - 0.5) * g.tw * 0.85;
    const py = cy + (rnd() - 0.5) * g.th * 0.5;
    ctx.fillStyle = rnd() < 0.55 ? 'rgba(200,235,130,0.28)' : 'rgba(14,52,16,0.34)';
    ctx.beginPath();
    ctx.ellipse(px, py, 0.8 + rnd() * 1.9, 0.5 + rnd() * 0.8, rnd() * 3.14, 0, 7);
    ctx.fill();
  }
  ctx.restore();
  // Volumetric leaf clusters: three shaded layers of leaf balls along
  // the hedge volume — real geometry, not a flat texture.
  const along = Math.max(3, Math.round(Math.hypot(B.x - A.x, B.y - A.y) / (g.tw * 0.16)));
  for (let layer = 0; layer < 3; layer++) {
    for (let k = 0; k <= along; k++) {
      const f = k / along;
      const bx = A.x + (B.x - A.x) * f + (A2.x - A.x) * (0.25 + layer * 0.25);
      const by = A.y + (B.y - A.y) * f + (A2.y - A.y) * (0.25 + layer * 0.25) - h * (0.72 + layer * 0.14);
      const r = g.tw * (0.085 + rnd() * 0.05);
      const grad = ctx.createRadialGradient(
        bx - r * 0.35, by - r * 0.4, r * 0.15, bx, by, r);
      const lit = layer === 2;
      grad.addColorStop(0, lit ? '#9fd06a' : '#5da24e');
      grad.addColorStop(0.55, lit ? '#4c8a3c' : '#2f6b30');
      grad.addColorStop(1, '#173d1e');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(bx, by, r, r * 0.78, 0, 0, 7);
      ctx.fill();
      // individual leaf glints
      for (let m = 0; m < 5; m++) {
        ctx.fillStyle = rnd() < 0.5
          ? 'rgba(215,245,160,0.5)' : 'rgba(20,60,24,0.45)';
        ctx.beginPath();
        ctx.ellipse(bx + (rnd() - 0.5) * r * 1.3,
          by + (rnd() - 0.5) * r, 1.1 + rnd() * 1.4,
          0.7 + rnd() * 0.8, rnd() * 3.14, 0, 7);
        ctx.fill();
      }
    }
  }
  // Unified Blender hedge model sprite along the wall.
  if (SPRITES.hedge) {
    const mx = (A.x + B.x + A2.x + B2.x) / 4;
    const my = (A.y + B.y + A2.y + B2.y) / 4;
    const w = g.tw * 0.78, hh = w * 0.82;
    ctx.save();
    if (B.y < A.y) { ctx.translate(mx, 0); ctx.scale(-1, 1); ctx.translate(-mx, 0); }
    ctx.drawImage(SPRITES.hedge, mx - w / 2, my - hh + g.th * 0.32, w, hh);
    ctx.restore();
  }
  // Rim light along the sun-facing top edge.
  ctx.strokeStyle = 'rgba(255,246,200,0.55)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(top[3].x, top[3].y); ctx.lineTo(top[2].x, top[2].y);
  ctx.stroke();
  // Depth fog: far hedges melt into the Aegean haze.
  const fog = 0.20 * (1 - depth01) * (1 - depth01);
  if (fog > 0.01) {
    poly(ctx, top, `rgba(205,215,235,${fog.toFixed(3)})`);
  }
}

function groundShadow(ctx, x, y, r) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.42, 0, 0, 7);
  ctx.fill();
}

/**
 * Draw the whole garden in isometric 3D. `beeCell` is the bee's
 * fractional grid position for smooth flight between cells.
 */
export function drawIso(ctx, run, t, beeCell) {
  const { maze, garden } = run;
  const pal = garden.palette;
  const g = isoGeometry(maze);

  // Aegean sky: dawn melts from mist-violet to peach gold; night is
  // deep Aegean blue. The garden floats on a marble platform in cloud.
  const sky = ctx.createLinearGradient(0, 0, 0, LAYOUT.height);
  if (garden.dawn) {
    sky.addColorStop(0, '#7d76ad');
    sky.addColorStop(0.45, '#d99a86');
    sky.addColorStop(1, '#eec39a');
  } else {
    sky.addColorStop(0, pal.sky);
    sky.addColorStop(1, pal.deep);
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, LAYOUT.panelX, LAYOUT.height);
  // Blender-rendered Olympus backdrop (real sun, mountains, cloud sea).
  const backdrop = SPRITES[garden.dawn ? 'backdrop-dawn' : 'backdrop-night'];
  if (backdrop) ctx.drawImage(backdrop, 0, 0, LAYOUT.panelX, LAYOUT.height);
  // Distant Olympus silhouette.
  ctx.fillStyle = garden.dawn ? 'rgba(90,70,120,0.35)' : 'rgba(8,14,34,0.55)';
  ctx.beginPath();
  ctx.moveTo(0, 560);
  ctx.lineTo(150, 430); ctx.lineTo(300, 520); ctx.lineTo(470, 400);
  ctx.lineTo(640, 530); ctx.lineTo(820, 440); ctx.lineTo(976, 540);
  ctx.lineTo(976, 800); ctx.lineTo(0, 800);
  ctx.closePath(); ctx.fill();
  // Marble platform under the maze diamond.
  const corners = [proj(g, 0, 0), proj(g, maze.cols, 0),
    proj(g, maze.cols, maze.rows), proj(g, 0, maze.rows)];
  const drop = g.tw * 0.55;
  ctx.fillStyle = garden.dawn ? '#d9c8ae' : '#5a6480';
  ctx.beginPath();
  ctx.moveTo(corners[3].x, corners[3].y);
  ctx.lineTo(corners[2].x, corners[2].y);
  ctx.lineTo(corners[2].x, corners[2].y + drop);
  ctx.lineTo(corners[3].x, corners[3].y + drop);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = garden.dawn ? '#c4ae8e' : '#48526e';
  ctx.beginPath();
  ctx.moveTo(corners[1].x, corners[1].y);
  ctx.lineTo(corners[2].x, corners[2].y);
  ctx.lineTo(corners[2].x, corners[2].y + drop);
  ctx.lineTo(corners[1].x, corners[1].y + drop);
  ctx.closePath(); ctx.fill();
  // Cloud sea drifting around the platform.
  for (let i = 0; i < 22; i++) {
    const cx = (i * 149.7 + Math.sin(t * 0.12 + i * 2.3) * 26 + 1024) % 1024 - 24;
    const cy = 618 + (i % 5) * 38 + Math.cos(t * 0.09 + i) * 6;
    const cr = 52 + (i % 4) * 22;
    const cloud = ctx.createRadialGradient(cx, cy, 0, cx, cy, cr);
    const tint = garden.dawn ? '255,238,220' : '190,205,235';
    cloud.addColorStop(0, `rgba(${tint},0.50)`);
    cloud.addColorStop(1, `rgba(${tint},0)`);
    ctx.fillStyle = cloud;
    ctx.beginPath(); ctx.ellipse(cx, cy, cr * 1.7, cr * 0.52, 0, 0, 7); ctx.fill();
  }
  // Cypress sentinels and blossom clusters on the platform rim.
  const rim = [corners[3], corners[2], corners[1]];
  for (let i = 0; i < 9; i++) {
    const seg = i < 5 ? 0 : 1;
    const f = (i % 5) / 4;
    const px = rim[seg].x + (rim[seg + 1].x - rim[seg].x) * f;
    const py = rim[seg].y + (rim[seg + 1].y - rim[seg].y) * f;
    const ch = g.tw * (0.9 + (i % 3) * 0.22);
    ctx.fillStyle = garden.dawn ? 'rgba(38,84,58,0.92)' : 'rgba(20,52,44,0.95)';
    ctx.beginPath();
    ctx.moveTo(px, py - ch);
    ctx.quadraticCurveTo(px + g.tw * 0.16, py - ch * 0.45, px + g.tw * 0.10, py);
    ctx.lineTo(px - g.tw * 0.10, py);
    ctx.quadraticCurveTo(px - g.tw * 0.16, py - ch * 0.45, px, py - ch);
    ctx.fill();
    if (i % 2 === 0) {
      ctx.fillStyle = 'rgba(240,170,205,0.85)';
      for (let k = 0; k < 5; k++) {
        ctx.beginPath();
        ctx.arc(px + Math.sin(i * 7 + k * 2.4) * g.tw * 0.22,
          py - ch * 0.25 - k * 4, 3.2, 0, 7);
        ctx.fill();
      }
    }
  }
  // Waterfalls spilling off the platform into cloud.
  for (const f of [0.22, 0.55, 0.85]) {
    const wx = corners[3].x + (corners[2].x - corners[3].x) * f;
    const wy = corners[3].y + (corners[2].y - corners[3].y) * f;
    const fall = ctx.createLinearGradient(0, wy, 0, wy + 150);
    fall.addColorStop(0, 'rgba(190,230,255,0.75)');
    fall.addColorStop(1, 'rgba(190,230,255,0)');
    ctx.fillStyle = fall;
    const sway = Math.sin(t * 1.4 + f * 9) * 3;
    ctx.beginPath();
    ctx.moveTo(wx - 7, wy);
    ctx.lineTo(wx + 7, wy);
    ctx.lineTo(wx + 12 + sway, wy + 150);
    ctx.lineTo(wx - 12 + sway, wy + 150);
    ctx.closePath(); ctx.fill();
  }
  drawGlow(ctx, 110, 92, garden.dawn ? 170 : 110,
    garden.dawn ? 'rgba(255,180,80,0.85)' : 'rgba(255,238,180,0.5)');
  ctx.fillStyle = garden.dawn ? '#fff3c4' : '#f7ead0';
  ctx.beginPath(); ctx.arc(110, 92, garden.dawn ? 40 : 30, 0, 7); ctx.fill();

  // Classical marble terrace: expanded deck, balustrade, corner urns.
  const deck = [proj(g, -1.15, -1.15), proj(g, maze.cols + 1.15, -1.15),
    proj(g, maze.cols + 1.15, maze.rows + 1.15), proj(g, -1.15, maze.rows + 1.15)];
  polyTex(ctx, deck, 'tex-marble', garden.dawn
    ? 'rgba(255,224,180,0.34)' : 'rgba(140,160,210,0.30)');
  ctx.strokeStyle = garden.dawn ? 'rgba(255,240,205,0.9)' : 'rgba(190,205,240,0.8)';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  deck.forEach((pt, i) => (i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y)));
  ctx.closePath(); ctx.stroke();
  // Balustrade pillars along the two front deck edges.
  for (const [p0, p1] of [[deck[3], deck[2]], [deck[2], deck[1]]]) {
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const px = p0.x + (p1.x - p0.x) * f;
      const py = p0.y + (p1.y - p0.y) * f;
      const ph = g.tw * 0.34;
      ctx.fillStyle = garden.dawn ? '#e8dcc4' : '#8b98b8';
      ctx.fillRect(px - 2.2, py - ph, 4.4, ph);
      ctx.fillStyle = garden.dawn ? '#c9a45c' : '#a8b6d8';
      ctx.beginPath(); ctx.arc(px, py - ph - 2.4, 3.1, 0, 7); ctx.fill();
    }
  }
  // Golden urns at deck corners.
  for (const c of deck) {
    const uw = g.tw * 0.34;
    ctx.fillStyle = '#d9a84e';
    ctx.beginPath();
    ctx.ellipse(c.x, c.y - uw * 0.55, uw * 0.5, uw * 0.34, 0, 0, 7);
    ctx.fill();
    ctx.fillRect(c.x - uw * 0.14, c.y - uw * 0.3, uw * 0.28, uw * 0.3);
    drawGlow(ctx, c.x, c.y - uw * 0.8, uw * 1.15, 'rgba(255,205,110,0.55)');
  }
  // Warm golden-hour wash unifying maze, terrace and backdrop.
  const wash = ctx.createLinearGradient(0, 0, 976, 800);
  wash.addColorStop(0, garden.dawn ? 'rgba(255,190,110,0.13)' : 'rgba(120,150,230,0.08)');
  wash.addColorStop(1, 'rgba(90,70,160,0.10)');
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, 976, 800);

  const drawables = [];
  const add = (depth, fn) => drawables.push({ depth, fn });

  // Floors, with explored cells lit and the golden thread on top.
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const cell = y * maze.cols + x;
      add(x + y, () => {
        const tile = [proj(g, x, y), proj(g, x + 1, y),
          proj(g, x + 1, y + 1), proj(g, x, y + 1)];
        polyTex(ctx, tile, 'tex-marble', (x + y) % 2 ? 'rgba(150,175,105,0.34)' : 'rgba(118,152,88,0.34)');
        if (run.visited.has(cell)) poly(ctx, tile, 'rgba(255,214,120,0.16)');
      });
    }
  }

  // Hedge walls as boxes. North/west edges belong to their cell;
  // the far south/east boundary is drawn from the last row/column.
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const walls = maze.walls[y * maze.cols + x];
      if (walls & WALL.N) {
        add(x + y + 0.01, () => drawWallBox(ctx, g, pal,
          { gx: x, gy: y }, { gx: x + 1, gy: y }, 0, 1, (x + y) / (maze.cols + maze.rows)));
      }
      if (walls & WALL.W) {
        add(x + y + 0.01, () => drawWallBox(ctx, g, pal,
          { gx: x, gy: y }, { gx: x, gy: y + 1 }, 1, 0, (x + y) / (maze.cols + maze.rows)));
      }
      if (y === maze.rows - 1 && (walls & WALL.S)) {
        add(x + y + 1.01, () => drawWallBox(ctx, g, pal,
          { gx: x, gy: y + 1 }, { gx: x + 1, gy: y + 1 }, 0, -1));
      }
      if (x === maze.cols - 1 && (walls & WALL.E)) {
        add(x + y + 1.01, () => drawWallBox(ctx, g, pal,
          { gx: x + 1, gy: y }, { gx: x + 1, gy: y + 1 }, -1, 0));
      }
    }
  }

  const entity = (cell, draw) => {
    const { x, y } = cellXY(maze, cell);
    add(x + y + 0.55, () => {
      const c = proj(g, x + 0.5, y + 0.5);
      groundShadow(ctx, c.x, c.y + g.th * 0.18, g.tw * 0.30);
      draw(c.x, c.y - g.wallH * 0.55);
    });
  };

  maze.flowers.forEach((cell, i) => entity(cell, (x, y) => {
    const picked = (run.pollenMask & (1 << i)) !== 0;
    ctx.globalAlpha = picked ? 0.35 : 1;
    if (!sprite(ctx, 'flower', x, y + Math.sin(t * 1.6 + cell) * 2, g.tw * 1.25)) {
      drawFlower(ctx, x, y, g.tw * 0.9, t, picked, pal.accent);
    }
    ctx.globalAlpha = 1;
  }));
  if (maze.key >= 0 && !run.hasKey) {
    entity(maze.key, (x, y) => {
      if (!sprite(ctx, 'key', x, y + Math.sin(t * 2.8) * 3, g.tw * 1.15)) {
        drawKey(ctx, x, y, g.tw * 0.9, t);
      }
    });
  }
  if (maze.gate >= 0) {
    entity(maze.gate, (x, y) => {
      ctx.globalAlpha = run.hasKey ? 0.45 : 1;
      if (!sprite(ctx, 'gate', x, y, g.tw * 1.35)) {
        drawGate(ctx, x, y, g.tw * 0.9, t, run.hasKey);
      }
      ctx.globalAlpha = 1;
    });
  }
  for (const w of run.wardens) {
    entity(w.cell ?? w.path[w.at], (x, y) => {
      if (!sprite(ctx, 'warden', x, y + Math.sin(t * 6 + x) * 2, g.tw * 1.3)) {
        drawWarden(ctx, x, y, g.tw * 0.95, t, w.kind);
      }
      ctx.fillStyle = '#ffb37a';
      ctx.font = `bold ${Math.max(10, g.tw * 0.24)}px Verdana, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(w.kind === 'hunter' ? 'HUNTER' : 'WARDEN', x, y - g.tw * 0.72);
      ctx.textAlign = 'left';
    });
  }
  entity(maze.exit, (x, y) => {
    if (!sprite(ctx, 'hive', x, y, g.tw * 1.85)) {
      drawHive(ctx, x, y, g.tw * 1.05, t, pollenDone(run));
    }
    ctx.fillStyle = '#ffd54f';
    ctx.font = `bold ${Math.max(11, g.tw * 0.26)}px Verdana, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', x, y - g.tw * 0.86);
    ctx.textAlign = 'left';
  });

  if (run.mode.ghost && run.startedAt !== null) {
    const idx = Math.min(run.optimalPath.length - 1, Math.floor(run.ghostAt));
    entity(run.optimalPath[idx], (x, y) =>
      drawBee(ctx, x, y, g.tw * 0.95, t, 1, 0, true));
  }

  // The bee herself, at her fractional position, bobbing over her shadow.
  add(beeCell.x + beeCell.y + 0.6, () => {
    const c = proj(g, beeCell.x + 0.5, beeCell.y + 0.5);
    groundShadow(ctx, c.x, c.y + g.th * 0.18, g.tw * 0.32);
    const by = c.y - g.wallH * 0.62 + Math.sin(t * 5.2) * 2.5;
    if (!sprite(ctx, 'bee', c.x, by, g.tw * 1.35)) {
      drawBee(ctx, c.x, by, g.tw * 1.05, t, run.facing, pollenCount(run));
    }
  });

  drawables.sort((a, b) => a.depth - b.depth);
  for (const d of drawables) d.fn();

  // Golden thread across the floors, recent stretch bright.
  const thread = run.route.slice(-42);
  ctx.strokeStyle = 'rgba(255,205,80,0.95)';
  ctx.lineWidth = Math.max(2, g.tw * 0.07);
  ctx.setLineDash([0.1, Math.max(6, g.tw * 0.22)]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  thread.forEach((cell, i) => {
    const { x, y } = cellXY(maze, cell);
    const c = proj(g, x + 0.5, y + 0.5);
    if (i === 0) ctx.moveTo(c.x, c.y); else ctx.lineTo(c.x, c.y);
  });
  ctx.stroke();
  ctx.setLineDash([]);

  // Mist mode: soft fog closing in beyond the bee's glow.
  if (run.mode.fog) {
    const c = proj(g, beeCell.x + 0.5, beeCell.y + 0.5);
    const radius = g.tw * run.mode.fog * 0.62 * (1 + Math.sin(t * 0.8) * 0.04);
    const fog = ctx.createRadialGradient(c.x, c.y, radius * 0.35, c.x, c.y, radius);
    fog.addColorStop(0, 'rgba(10,18,38,0)');
    fog.addColorStop(1, 'rgba(10,18,38,0.78)');
    ctx.fillStyle = fog;
    ctx.fillRect(0, 0, LAYOUT.panelX, LAYOUT.height);
  }

  // Fireflies drifting over the hedges.
  for (let i = 0; i < 26; i++) {
    const fx = (i * 173.3 + Math.sin(t * 0.35 + i * 1.7) * 46 + LAYOUT.panelX) % LAYOUT.panelX;
    const fy = 90 + ((i * 97.7 + Math.cos(t * 0.27 + i) * 30) % 620);
    drawGlow(ctx, fx, fy, 9, 'rgba(255,240,160,0.8)',
      0.30 + 0.28 * Math.sin(t * 1.8 + i * 2.1));
  }

}
