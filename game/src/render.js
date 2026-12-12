// render.js — all art is drawn in code on one 1280x720 canvas:
// coral walls over drowned stone, a golden temple gate, glowing
// pearls, a little brass-helmet diver, god rays, bubbles, the HUD,
// the filling reef map and the finish tablet. No images, no fonts
// fetched; system serif for the temple lettering, sans for numbers.

import { cellHash, WALL_NORTH, WALL_EAST, WALL_SOUTH, WALL_WEST } from './maze-gen.js';
import { formatClock, elapsedNow, gateIsOpen, ratingFor, compassTarget, PEARLS_TO_OPEN } from './state.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const MAZE_BOX = { x: 16, y: 92, w: 864, h: 612 };
const PANEL_BOX = { x: 896, y: 92, w: 368, h: 612 };

const INK = '#e8fbff';
const TEAL = '#1fd6c4';
const CYAN = '#63f2ff';
const GOLD = '#ffc94d';
const GOLD_DEEP = '#e08a1e';
const CORAL = '#ff7a9c';
const PANEL_BG = 'rgba(4,34,46,0.92)';

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Trebuchet MS", Verdana, sans-serif';

// Where the maze sits on screen; a camera (screenshot close-up of the
// gate) zooms toward a focus cell while keeping the frame filled.
export function mazeGeometry(run, ui) {
  const base = Math.min(MAZE_BOX.w / run.maze.cols, MAZE_BOX.h / run.maze.rows);
  const scale = ui && ui.camera ? ui.camera.scale : 1;
  const cell = base * scale;
  const w = cell * run.maze.cols;
  const h = cell * run.maze.rows;
  let ox = MAZE_BOX.x + (MAZE_BOX.w - w) / 2;
  let oy = MAZE_BOX.y + (MAZE_BOX.h - h) / 2;
  if (ui && ui.camera) {
    ox = MAZE_BOX.x + MAZE_BOX.w / 2 - (ui.camera.cx + 0.5) * cell;
    oy = MAZE_BOX.y + MAZE_BOX.h / 2 - (ui.camera.cy + 0.5) * cell;
    // A little overscroll into open water keeps a corner gate and
    // the diver beside it inside the frame.
    ox = Math.min(MAZE_BOX.x + 72, Math.max(MAZE_BOX.x + MAZE_BOX.w - w - 72, ox));
    oy = Math.min(MAZE_BOX.y + 52, Math.max(MAZE_BOX.y + MAZE_BOX.h - h - 52, oy));
  }
  return { cell, ox, oy, w, h, box: MAZE_BOX };
}

export function cellCentre(geo, x, y) {
  return { px: geo.ox + (x + 0.5) * geo.cell, py: geo.oy + (y + 0.5) * geo.cell };
}

// Clickable panel controls; main.js hit-tests the same rectangles.
export function panelButtons(run) {
  const x = PANEL_BOX.x + 20;
  const w = PANEL_BOX.w - 40;
  const buttons = [];
  const labels = [
    ['shallows', 'SHALLOWS\n15×11'],
    ['reef', 'CORAL REEF\n21×15'],
    ['abyss', 'THE ABYSS\n29×21'],
  ];
  labels.forEach(([id, label], i) => {
    buttons.push({
      id: `difficulty:${id}`,
      label,
      x: x + i * ((w - 16) / 3 + 8),
      y: 596,
      w: (w - 16) / 3,
      h: 40,
      active: run.difficulty.id === id,
    });
  });
  buttons.push({ id: 'new-dive', label: 'NEW DIVE (N)', x, y: 648, w: (w - 10) / 2, h: 40 });
  buttons.push({ id: 'sound', label: 'SOUND (M)', x: x + (w + 10) / 2, y: 648, w: (w - 10) / 2, h: 40 });
  return buttons;
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawDeepBackground(ctx, nowMs) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  grad.addColorStop(0, '#07304a');
  grad.addColorStop(0.45, '#042236');
  grad.addColorStop(1, '#02121f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Slanted god rays from the surface.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 6; i++) {
    const sway = Math.sin(nowMs / 4200 + i * 1.7) * 26;
    const topX = 90 + i * 210 + sway;
    const ray = ctx.createLinearGradient(topX, 0, topX + 190, VIEW_H);
    ray.addColorStop(0, 'rgba(120,240,255,0.10)');
    ray.addColorStop(1, 'rgba(120,240,255,0)');
    ctx.fillStyle = ray;
    ctx.beginPath();
    ctx.moveTo(topX, -10);
    ctx.lineTo(topX + 64, -10);
    ctx.lineTo(topX + 300, VIEW_H);
    ctx.lineTo(topX + 120, VIEW_H);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  drawAmbientBubbles(ctx, nowMs);
}

// Slow bubbles everywhere; positions derive from the clock alone so
// screenshot frames at a fixed time are identical every run.
function drawAmbientBubbles(ctx, nowMs) {
  ctx.save();
  for (let i = 0; i < 46; i++) {
    const seedX = cellHash(i, 3, 11);
    const speed = 0.008 + cellHash(i, 5, 12) * 0.016;
    const y = VIEW_H - ((nowMs * speed + cellHash(i, 7, 13) * VIEW_H) % (VIEW_H + 40)) + 20;
    const x = seedX * VIEW_W + Math.sin(nowMs / 900 + i) * 7;
    const r = 1.6 + cellHash(i, 9, 14) * 4.2;
    ctx.strokeStyle = 'rgba(170,245,255,0.35)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(220,255,255,0.5)';
    ctx.beginPath();
    ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawHudBar(ctx, run, ui, nowMs) {
  ctx.fillStyle = 'rgba(3,26,38,0.94)';
  roundedRect(ctx, 16, 14, VIEW_W - 32, 66, 14);
  ctx.fill();
  ctx.strokeStyle = 'rgba(99,242,255,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = GOLD;
  ctx.font = `700 30px ${SERIF}`;
  ctx.fillText('PEARLDEEP RUINS', 36, 40);
  ctx.fillStyle = 'rgba(190,240,250,0.85)';
  ctx.font = `600 14px ${SANS}`;
  ctx.fillText('gather 3 pearls · open the Golden Gate', 38, 66);

  const stats = [
    { label: 'TIME', value: formatClock(elapsedNow(run, nowMs)), x: 470 },
    { label: 'STEPS', value: String(run.steps), x: 620 },
  ];
  for (const s of stats) {
    ctx.fillStyle = 'rgba(140,225,240,0.9)';
    ctx.font = `700 13px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText(s.label, s.x, 30);
    ctx.fillStyle = INK;
    ctx.font = `700 32px ${SANS}`;
    ctx.fillText(s.value, s.x, 58);
  }
  // Pearl tally: three spheres that fill as the reef gives them up.
  ctx.fillStyle = 'rgba(140,225,240,0.9)';
  ctx.font = `700 13px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillText('PEARLS', 790, 30);
  for (let i = 0; i < PEARLS_TO_OPEN; i++) {
    drawPearlOrb(ctx, 748 + i * 42, 57, 14, i < run.pearlsHeld, nowMs);
  }
  ctx.fillStyle = INK;
  ctx.font = `700 28px ${SANS}`;
  ctx.textAlign = 'left';
  ctx.fillText(`${run.pearlsHeld}/${PEARLS_TO_OPEN}`, 872, 58);
  ctx.textAlign = 'right';
  ctx.fillStyle = gateIsOpen(run) ? GOLD : 'rgba(190,240,250,0.9)';
  ctx.font = `700 19px ${SANS}`;
  ctx.fillText(gateIsOpen(run) ? 'GATE OPEN — SWIM!' : `${run.difficulty.label} · seed ${run.seed}`, VIEW_W - 36, 40);
  ctx.fillStyle = 'rgba(150,215,230,0.75)';
  ctx.font = `600 14px ${SANS}`;
  ctx.fillText(ui.muted ? 'sound off' : 'WASD / arrows / click to swim', VIEW_W - 36, 65);
  ctx.textAlign = 'left';
}

function drawPearlOrb(ctx, cx, cy, r, lit, nowMs) {
  if (lit) {
    const halo = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, r * 1.85);
    halo.addColorStop(0, 'rgba(255,214,240,0.55)');
    halo.addColorStop(1, 'rgba(255,214,240,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.85, 0, Math.PI * 2);
    ctx.fill();
  }
  const body = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.15, cx, cy, r);
  if (lit) {
    body.addColorStop(0, '#ffffff');
    body.addColorStop(0.55, '#ffd9ec');
    body.addColorStop(1, '#e58ac0');
  } else {
    body.addColorStop(0, 'rgba(150,190,205,0.5)');
    body.addColorStop(1, 'rgba(70,110,130,0.5)');
  }
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  if (lit) {
    const tw = 0.6 + 0.4 * Math.sin(nowMs / 300 + cx);
    ctx.strokeStyle = `rgba(255,255,255,${0.75 * tw})`;
    ctx.lineWidth = 1.6;
    const s = r * 0.85;
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.55 - s * 0.4, cy - r * 0.6);
    ctx.lineTo(cx + r * 0.55 + s * 0.4, cy - r * 0.6);
    ctx.moveTo(cx + r * 0.55, cy - r * 0.6 - s * 0.4);
    ctx.lineTo(cx + r * 0.55, cy - r * 0.6 + s * 0.4);
    ctx.stroke();
  }
}

// Drowned stone floor: teal tiles, sand speckle, the odd shell.
function drawFloor(ctx, run, geo, ui) {
  const { maze } = run;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const px = geo.ox + x * geo.cell;
      const py = geo.oy + y * geo.cell;
      const tone = cellHash(x, y, 21);
      const explored = ui.revealAll || run.explored[y * maze.cols + x];
      if (!explored) {
        ctx.fillStyle = tone > 0.5 ? '#07222f' : '#051a26';
        ctx.fillRect(px, py, geo.cell + 1, geo.cell + 1);
        continue;
      }
      const base = 8 + Math.floor(tone * 10);
      ctx.fillStyle = `rgb(${base},${58 + Math.floor(tone * 26)},${72 + Math.floor(tone * 26)})`;
      ctx.fillRect(px, py, geo.cell + 1, geo.cell + 1);
      ctx.strokeStyle = 'rgba(10,40,52,0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(px + 1.5, py + 1.5, geo.cell - 3, geo.cell - 3);
      // Sand and shell flecks, fixed per cell.
      for (let k = 0; k < 3; k++) {
        const fx = px + cellHash(x, y, 30 + k) * geo.cell;
        const fy = py + cellHash(x, y, 40 + k) * geo.cell;
        ctx.fillStyle = k === 0 ? 'rgba(240,220,170,0.35)' : 'rgba(160,235,235,0.22)';
        ctx.beginPath();
        ctx.arc(fx, fy, Math.max(1, geo.cell * 0.035), 0, Math.PI * 2);
        ctx.fill();
      }
      if (cellHash(x, y, 55) > 0.93) {
        ctx.fillStyle = 'rgba(255,160,120,0.5)';
        const sx = px + geo.cell * 0.5;
        const sy = py + geo.cell * 0.5;
        for (let arm = 0; arm < 5; arm++) {
          const a = (arm / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(sx + Math.cos(a) * geo.cell * 0.14, sy + Math.sin(a) * geo.cell * 0.14, geo.cell * 0.07, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }
}

// Coral-crusted walls: a dark body, a lit crest, glowing polyps.
function drawWalls(ctx, run, geo, ui, nowMs) {
  const { maze } = run;
  const segments = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const walls = maze.walls[y * maze.cols + x];
      const px = geo.ox + x * geo.cell;
      const py = geo.oy + y * geo.cell;
      const seen = ui.revealAll || run.explored[y * maze.cols + x];
      if (walls & WALL_NORTH) segments.push([px, py, px + geo.cell, py, seen, x, y, 1]);
      if (walls & WALL_WEST) segments.push([px, py, px, py + geo.cell, seen, x, y, 2]);
      if (x === maze.cols - 1 && walls & WALL_EAST) segments.push([px + geo.cell, py, px + geo.cell, py + geo.cell, seen, x, y, 3]);
      if (y === maze.rows - 1 && walls & WALL_SOUTH) segments.push([px, py + geo.cell, px + geo.cell, py + geo.cell, seen, x, y, 4]);
    }
  }
  ctx.lineCap = 'round';
  const passes = [
    { width: geo.cell * 0.3, style: 'rgba(2,18,26,0.85)', dy: geo.cell * 0.05 },
    { width: geo.cell * 0.21, style: null, dy: 0 },
    { width: geo.cell * 0.07, style: null, dy: -geo.cell * 0.045 },
  ];
  for (const pass of passes) {
    for (const [x1, y1, x2, y2, seen] of segments) {
      ctx.strokeStyle = pass.style || (seen ? (pass.dy === 0 ? '#0f6a72' : '#2bb3a6') : 'rgba(28,84,98,0.85)');
      ctx.lineWidth = Math.max(2, pass.width);
      ctx.beginPath();
      ctx.moveTo(x1, y1 + pass.dy);
      ctx.lineTo(x2, y2 + pass.dy);
      ctx.stroke();
    }
  }
  // Glowing coral polyps studding the lit walls.
  const polypColours = [CORAL, '#ffb26b', GOLD, '#7df0d4'];
  for (const [x1, y1, x2, y2, seen, cx, cy, side] of segments) {
    if (!seen) continue;
    const count = cellHash(cx, cy, 60 + side) > 0.45 ? 2 : 1;
    for (let k = 0; k < count; k++) {
      const t = 0.2 + cellHash(cx, cy, 70 + side * 3 + k) * 0.6;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      const colour = polypColours[Math.floor(cellHash(cx, cy, 80 + side + k) * polypColours.length)];
      const pulse = 0.75 + 0.25 * Math.sin(nowMs / 700 + cx * 1.3 + cy);
      ctx.fillStyle = colour;
      ctx.globalAlpha = 0.9 * pulse;
      ctx.beginPath();
      ctx.arc(px, py - geo.cell * 0.05, Math.max(1.6, geo.cell * 0.055), 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

// The Golden Gate: twin pillars, a carved arch, steps, and either a
// sealed door with a pearl lock or a blaze of open light.
function drawGoldenGate(ctx, run, geo, nowMs) {
  const centre = cellCentre(geo, run.maze.gate.x, run.maze.gate.y);
  const u = geo.cell;
  // Keep the whole temple inside the frame even when the gate cell
  // hugs a corner of the reef.
  const px = Math.min(geo.ox + geo.w - u * 0.98, Math.max(geo.ox + u * 0.98, centre.px));
  const py = Math.min(geo.oy + geo.h - u * 0.72, Math.max(geo.oy + u * 1.28, centre.py));
  const open = gateIsOpen(run);
  ctx.save();
  ctx.translate(px, py);
  const glow = ctx.createRadialGradient(0, 0, u * 0.2, 0, 0, u * 2.6);
  glow.addColorStop(0, open ? 'rgba(255,201,77,0.65)' : 'rgba(255,170,60,0.34)');
  glow.addColorStop(1, 'rgba(255,170,60,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, u * 2.6, 0, Math.PI * 2);
  ctx.fill();
  // Steps up to the threshold.
  for (let i = 0; i < 3; i++) {
    ctx.fillStyle = i % 2 ? '#8a6a34' : '#a37f3e';
    const w = u * (1.7 - i * 0.28);
    ctx.fillRect(-w / 2, u * (0.62 - i * 0.13), w, u * 0.13);
  }
  // Door leaf.
  const doorGrad = ctx.createLinearGradient(0, -u * 0.85, 0, u * 0.6);
  if (open) {
    doorGrad.addColorStop(0, '#fff3c4');
    doorGrad.addColorStop(0.6, '#ffd35e');
    doorGrad.addColorStop(1, '#ff9d2e');
  } else {
    doorGrad.addColorStop(0, '#274b57');
    doorGrad.addColorStop(1, '#122e3a');
  }
  ctx.fillStyle = doorGrad;
  roundedRect(ctx, -u * 0.42, -u * 0.82, u * 0.84, u * 1.42, u * 0.3);
  ctx.fill();
  ctx.strokeStyle = GOLD_DEEP;
  ctx.lineWidth = Math.max(2, u * 0.05);
  ctx.stroke();
  if (open) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 5; i++) {
      const a = -Math.PI / 2 + (i - 2) * 0.42 + Math.sin(nowMs / 900) * 0.05;
      ctx.strokeStyle = 'rgba(255,230,160,0.5)';
      ctx.lineWidth = u * 0.09;
      ctx.beginPath();
      ctx.moveTo(0, -u * 0.1);
      ctx.lineTo(Math.cos(a) * u * 1.9, -u * 0.1 + Math.sin(a) * u * 1.9);
      ctx.stroke();
    }
    ctx.restore();
  } else {
    // Chains and the three-pearl seal.
    ctx.strokeStyle = 'rgba(200,215,225,0.85)';
    ctx.lineWidth = Math.max(2, u * 0.045);
    ctx.setLineDash([u * 0.09, u * 0.06]);
    ctx.beginPath();
    ctx.moveTo(-u * 0.5, -u * 0.55);
    ctx.lineTo(u * 0.5, u * 0.3);
    ctx.moveTo(u * 0.5, -u * 0.55);
    ctx.lineTo(-u * 0.5, u * 0.3);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#5a3d12';
    ctx.beginPath();
    ctx.arc(0, -u * 0.12, u * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = GOLD;
    ctx.lineWidth = Math.max(2, u * 0.045);
    ctx.stroke();
    for (let i = 0; i < PEARLS_TO_OPEN; i++) {
      const a = -Math.PI / 2 + (i - 1) * 2.1;
      drawPearlOrb(ctx, Math.cos(a) * u * 0.16, -u * 0.12 + Math.sin(a) * u * 0.16, u * 0.1, i < run.pearlsHeld, nowMs);
    }
  }
  // Pillars with capitals.
  for (const side of [-1, 1]) {
    const x = side * u * 0.62;
    const pillar = ctx.createLinearGradient(x - u * 0.13, 0, x + u * 0.13, 0);
    pillar.addColorStop(0, '#7c5a24');
    pillar.addColorStop(0.5, '#e9b95c');
    pillar.addColorStop(1, '#8a6528');
    ctx.fillStyle = pillar;
    ctx.fillRect(x - u * 0.13, -u * 0.78, u * 0.26, u * 1.4);
    ctx.fillRect(x - u * 0.2, -u * 0.94, u * 0.4, u * 0.18);
    ctx.fillRect(x - u * 0.2, u * 0.52, u * 0.4, u * 0.16);
    ctx.fillStyle = CORAL;
    ctx.beginPath();
    ctx.arc(x, -u * 0.85, u * 0.07, 0, Math.PI * 2);
    ctx.fill();
  }
  // Architrave and EXIT tablet.
  ctx.fillStyle = '#c9973f';
  roundedRect(ctx, -u * 0.92, -u * 1.22, u * 1.84, u * 0.3, u * 0.08);
  ctx.fill();
  ctx.fillStyle = '#3a2708';
  ctx.font = `700 ${Math.max(11, u * 0.3)}px ${SERIF}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EXIT', 0, -u * 1.06);
  ctx.restore();
}

function drawPearlInShell(ctx, px, py, u, nowMs, phase) {
  const bob = Math.sin(nowMs / 650 + phase) * u * 0.05;
  ctx.save();
  ctx.translate(px, py + bob);
  const halo = ctx.createRadialGradient(0, -u * 0.08, u * 0.1, 0, -u * 0.08, u * 0.95);
  halo.addColorStop(0, 'rgba(255,200,235,0.6)');
  halo.addColorStop(1, 'rgba(255,200,235,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, -u * 0.08, u * 0.95, 0, Math.PI * 2);
  ctx.fill();
  // Open shell: two ridged fans.
  for (const side of [-1, 1]) {
    ctx.fillStyle = side < 0 ? '#b4658f' : '#cf7fa5';
    ctx.beginPath();
    ctx.moveTo(0, u * 0.28);
    ctx.quadraticCurveTo(side * u * 0.52, u * 0.3, side * u * 0.46, -u * 0.12);
    ctx.quadraticCurveTo(side * u * 0.2, -u * 0.02, 0, u * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(90,35,65,0.6)';
    ctx.lineWidth = Math.max(1.2, u * 0.03);
    for (let rib = 1; rib <= 3; rib++) {
      ctx.beginPath();
      ctx.moveTo(0, u * 0.26);
      ctx.lineTo(side * u * 0.14 * rib, u * 0.28 - rib * u * 0.11);
      ctx.stroke();
    }
  }
  drawPearlOrb(ctx, 0, -u * 0.16, u * 0.31, true, nowMs + phase * 400);
  ctx.restore();
}

function drawLantern(ctx, px, py, u, nowMs) {
  const bob = Math.sin(nowMs / 800) * u * 0.04;
  ctx.save();
  ctx.translate(px, py + bob);
  const halo = ctx.createRadialGradient(0, 0, u * 0.1, 0, 0, u * 1.05);
  halo.addColorStop(0, 'rgba(255,190,90,0.65)');
  halo.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, u * 1.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#c9973f';
  ctx.lineWidth = Math.max(2, u * 0.05);
  ctx.beginPath();
  ctx.arc(0, -u * 0.42, u * 0.14, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = '#8a6528';
  ctx.fillRect(-u * 0.24, -u * 0.34, u * 0.48, u * 0.1);
  ctx.fillRect(-u * 0.24, u * 0.26, u * 0.48, u * 0.1);
  const flame = ctx.createRadialGradient(0, 0, 1, 0, 0, u * 0.3);
  flame.addColorStop(0, '#fff6d8');
  flame.addColorStop(0.55, '#ffcf6e');
  flame.addColorStop(1, 'rgba(255,140,40,0.15)');
  ctx.fillStyle = flame;
  roundedRect(ctx, -u * 0.2, -u * 0.26, u * 0.4, u * 0.52, u * 0.08);
  ctx.fill();
  ctx.strokeStyle = 'rgba(90,60,20,0.8)';
  ctx.lineWidth = Math.max(1.4, u * 0.035);
  for (const bx of [-0.2, 0, 0.2]) {
    ctx.beginPath();
    ctx.moveTo(u * bx, -u * 0.26);
    ctx.lineTo(u * bx, u * 0.26);
    ctx.stroke();
  }
  ctx.restore();
}

// The diver: brass helmet, glass face, kicking fins, headlamp beam.
function drawDiver(ctx, px, py, u, run, ui, nowMs) {
  const facing = ui.facingVec || { x: run.player.facing, y: 0 };
  ctx.save();
  ctx.translate(px, py);
  // Lamp beam toward the swim direction.
  const beamAngle = Math.atan2(facing.y, facing.x);
  const beam = ctx.createRadialGradient(0, 0, u * 0.2, 0, 0, u * 2.5);
  beam.addColorStop(0, 'rgba(255,240,190,0.34)');
  beam.addColorStop(1, 'rgba(255,240,190,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.arc(0, 0, u * 2.5, beamAngle - 0.42, beamAngle + 0.42);
  ctx.closePath();
  ctx.fill();
  const kick = Math.sin(nowMs / 130) * 0.5;
  const flip = run.player.facing;
  ctx.scale(flip, 1);
  // Fins.
  ctx.fillStyle = '#ffb26b';
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(-u * 0.34, side * u * 0.13);
    ctx.rotate(side * 0.35 + kick * side * 0.45);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(-u * 0.34, -u * 0.1);
    ctx.lineTo(-u * 0.38, u * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  // Suit body and air tank.
  ctx.fillStyle = '#0e7d8c';
  ctx.beginPath();
  ctx.ellipse(-u * 0.08, 0, u * 0.34, u * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c8d6da';
  roundedRect(ctx, -u * 0.3, -u * 0.3, u * 0.42, u * 0.15, u * 0.07);
  ctx.fill();
  ctx.fillStyle = GOLD_DEEP;
  ctx.fillRect(-u * 0.02, -u * 0.3, u * 0.07, u * 0.15);
  // Arm reaching forward.
  ctx.strokeStyle = '#0e7d8c';
  ctx.lineWidth = u * 0.13;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(u * 0.08, u * 0.16);
  ctx.quadraticCurveTo(u * 0.34, u * 0.3, u * 0.48, u * 0.14 + Math.sin(nowMs / 300) * u * 0.04);
  ctx.stroke();
  // Brass helmet with a glass face.
  const helmet = ctx.createRadialGradient(u * 0.16, -u * 0.12, u * 0.08, u * 0.24, 0, u * 0.36);
  helmet.addColorStop(0, '#ffe9a8');
  helmet.addColorStop(0.6, '#e9b95c');
  helmet.addColorStop(1, '#9a7028');
  ctx.fillStyle = helmet;
  ctx.beginPath();
  ctx.arc(u * 0.24, 0, u * 0.34, 0, Math.PI * 2);
  ctx.fill();
  const glass = ctx.createRadialGradient(u * 0.34, -u * 0.08, u * 0.04, u * 0.36, 0, u * 0.24);
  glass.addColorStop(0, '#d8fbff');
  glass.addColorStop(1, '#2a7d96');
  ctx.fillStyle = glass;
  ctx.beginPath();
  ctx.arc(u * 0.36, 0, u * 0.23, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#12303c';
  ctx.beginPath();
  ctx.arc(u * 0.42, -u * 0.05, u * 0.045, 0, Math.PI * 2);
  ctx.arc(u * 0.42, u * 0.09, u * 0.045, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#12303c';
  ctx.lineWidth = Math.max(1.4, u * 0.03);
  ctx.beginPath();
  ctx.arc(u * 0.44, u * 0.02, u * 0.09, 0.5, 2.2);
  ctx.stroke();
  // Headlamp.
  ctx.fillStyle = '#fff3c4';
  ctx.beginPath();
  ctx.arc(u * 0.24, -u * 0.36, u * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#9a7028';
  ctx.lineWidth = Math.max(1.6, u * 0.04);
  ctx.stroke();
  ctx.restore();
  // Rising breath bubbles.
  ctx.save();
  ctx.strokeStyle = 'rgba(200,250,255,0.7)';
  for (let i = 0; i < 3; i++) {
    const rise = ((nowMs / 900 + i / 3) % 1) * u * 0.9;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(px + flip * u * 0.3 + Math.sin(nowMs / 260 + i * 2) * 3, py - u * 0.4 - rise, 2.2 + i, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

function drawStartMarker(ctx, run, geo) {
  const { px, py } = cellCentre(geo, run.maze.start.x, run.maze.start.y);
  ctx.save();
  ctx.strokeStyle = 'rgba(99,242,255,0.75)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 5]);
  ctx.beginPath();
  ctx.arc(px, py, geo.cell * 0.36, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(190,245,255,0.9)';
  ctx.font = `700 ${Math.max(9, geo.cell * 0.24)}px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('START', px, py + (run.maze.start.y > run.maze.rows / 2 ? -geo.cell * 0.52 : geo.cell * 0.52));
  ctx.restore();
}

// Darkness beyond the lamp: explored reef stays dimly readable,
// the unknown is near-black, the diver's pool of light is bright.
function drawDarkness(ctx, run, geo, ui, playerPx) {
  if (ui.revealAll) return;
  const radius = (run.hasLantern ? 5.2 : 3.4) * geo.cell;
  const shade = ctx.createRadialGradient(playerPx.px, playerPx.py, radius * 0.35, playerPx.px, playerPx.py, radius * 1.75);
  shade.addColorStop(0, 'rgba(1,10,18,0)');
  shade.addColorStop(0.55, 'rgba(1,10,18,0.2)');
  shade.addColorStop(1, 'rgba(1,8,15,0.6)');
  ctx.fillStyle = shade;
  ctx.fillRect(MAZE_BOX.x, MAZE_BOX.y, MAZE_BOX.w, MAZE_BOX.h);
}

function drawMazeScene(ctx, run, ui, nowMs) {
  const geo = mazeGeometry(run, ui);
  ctx.fillStyle = PANEL_BG;
  roundedRect(ctx, MAZE_BOX.x - 4, MAZE_BOX.y - 4, MAZE_BOX.w + 8, MAZE_BOX.h + 8, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(99,242,255,0.3)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.save();
  roundedRect(ctx, MAZE_BOX.x, MAZE_BOX.y, MAZE_BOX.w, MAZE_BOX.h, 12);
  ctx.clip();
  ctx.fillStyle = '#02141f';
  ctx.fillRect(MAZE_BOX.x, MAZE_BOX.y, MAZE_BOX.w, MAZE_BOX.h);
  drawFloor(ctx, run, geo, ui);
  drawStartMarker(ctx, run, geo);
  // Click-to-swim route dots.
  if (ui.pathCells && ui.pathCells.length > 1) {
    ctx.fillStyle = 'rgba(255,240,190,0.85)';
    for (const c of ui.pathCells.slice(1)) {
      const { px, py } = cellCentre(geo, c.x, c.y);
      ctx.beginPath();
      ctx.arc(px, py, Math.max(2.4, geo.cell * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const gateSeen = ui.revealAll || run.explored[run.maze.gate.y * run.maze.cols + run.maze.gate.x];
  if (gateSeen) drawGoldenGate(ctx, run, geo, nowMs);
  run.pearls.forEach((pearl, i) => {
    if (pearl.taken) return;
    if (!ui.revealAll && !run.explored[pearl.y * run.maze.cols + pearl.x]) return;
    const { px, py } = cellCentre(geo, pearl.x, pearl.y);
    drawPearlInShell(ctx, px, py, geo.cell, nowMs, i * 2.1);
  });
  if (run.lantern && !run.lantern.taken) {
    const seen = ui.revealAll || run.explored[run.lantern.y * run.maze.cols + run.lantern.x];
    if (seen) {
      const { px, py } = cellCentre(geo, run.lantern.x, run.lantern.y);
      drawLantern(ctx, px, py, geo.cell, nowMs);
    }
  }
  drawWalls(ctx, run, geo, ui, nowMs);
  const playerPx = {
    px: geo.ox + (ui.playerFloat.x + 0.5) * geo.cell,
    py: geo.oy + (ui.playerFloat.y + 0.5) * geo.cell,
  };
  drawDarkness(ctx, run, geo, ui, playerPx);
  // The gate's glow and pearls shine back through the dark a little.
  if (gateSeen) drawGoldenGate(ctx, run, geo, nowMs); // over walls and dark: the goal always shines
  drawDiver(ctx, playerPx.px, playerPx.py, geo.cell, run, ui, nowMs);
  drawParticles(ctx, geo, ui);
  ctx.restore();
  return geo;
}

function drawParticles(ctx, geo, ui) {
  if (!ui.particles) return;
  for (const p of ui.particles) {
    const alpha = Math.max(0, p.life / p.maxLife);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = p.colour;
    ctx.beginPath();
    ctx.arc(geo.ox + (p.x + 0.5) * geo.cell, geo.oy + (p.y + 0.5) * geo.cell, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// The reef map: bright where you have swum, dark where you have not.
function drawMinimap(ctx, run, ui, x, y, w, h) {
  const { maze } = run;
  const revealMap = ui.revealMap !== undefined ? ui.revealMap : ui.revealAll;
  const cell = Math.min(w / maze.cols, h / maze.rows);
  const ox = x + (w - cell * maze.cols) / 2;
  const oy = y + (h - cell * maze.rows) / 2;
  ctx.fillStyle = '#03141f';
  roundedRect(ctx, x - 6, y - 6, w + 12, h + 12, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(99,242,255,0.35)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      const explored = revealMap || run.explored[cy * maze.cols + cx];
      ctx.fillStyle = explored ? '#177e8a' : '#071c29';
      ctx.fillRect(ox + cx * cell, oy + cy * cell, cell + 0.5, cell + 0.5);
    }
  }
  ctx.strokeStyle = 'rgba(150,250,240,0.9)';
  ctx.lineWidth = Math.max(1.1, cell * 0.16);
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let cy = 0; cy < maze.rows; cy++) {
    for (let cx = 0; cx < maze.cols; cx++) {
      if (!revealMap && !run.explored[cy * maze.cols + cx]) continue;
      const walls = maze.walls[cy * maze.cols + cx];
      const px = ox + cx * cell;
      const py = oy + cy * cell;
      if (walls & WALL_NORTH) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (walls & WALL_WEST) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (cx === maze.cols - 1 && walls & WALL_EAST) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      if (cy === maze.rows - 1 && walls & WALL_SOUTH) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();
  const dot = (cx, cy, colour, r) => {
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  const gateSeen = revealMap || run.explored[maze.gate.y * maze.cols + maze.gate.x];
  if (gateSeen) {
    ctx.fillStyle = GOLD;
    const gx = ox + maze.gate.x * cell;
    const gy = oy + maze.gate.y * cell;
    ctx.fillRect(gx - 1, gy - 1, cell + 2, cell + 2);
    ctx.strokeStyle = '#7c5410';
    ctx.lineWidth = 1.4;
    ctx.strokeRect(gx - 1, gy - 1, cell + 2, cell + 2);
  }
  for (const pearl of run.pearls) {
    if (pearl.taken) continue;
    if (!revealMap && !run.explored[pearl.y * maze.cols + pearl.x]) continue;
    dot(pearl.x, pearl.y, '#ffd9ec', Math.max(2.6, cell * 0.3));
  }
  if (run.lantern && !run.lantern.taken && (revealMap || run.explored[run.lantern.y * maze.cols + run.lantern.x])) {
    dot(run.lantern.x, run.lantern.y, '#ffcf6e', Math.max(2.4, cell * 0.26));
  }
  // Diver: white core, cyan ring, impossible to lose.
  const px = ox + (ui.playerFloat.x + 0.5) * cell;
  const py = oy + (ui.playerFloat.y + 0.5) * cell;
  ctx.strokeStyle = CYAN;
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(5, cell * 0.52), 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3, cell * 0.3), 0, Math.PI * 2);
  ctx.fill();
}

function drawCompass(ctx, run, cx, cy, r) {
  const target = compassTarget(run);
  const angle = Math.atan2(target.y - run.player.y, target.x - run.player.x);
  ctx.fillStyle = '#04222f';
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,201,77,0.75)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = 'rgba(190,240,250,0.8)';
  ctx.font = `700 12px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('N', cx, cy - r + 11);
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  ctx.fillStyle = target.kind === 'gate' ? GOLD : '#ffd9ec';
  ctx.beginPath();
  ctx.moveTo(r - 8, 0);
  ctx.lineTo(-6, -7);
  ctx.lineTo(-6, 7);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(cx, cy, 4, 0, Math.PI * 2);
  ctx.fill();
  return target;
}

function drawSidePanel(ctx, run, ui, nowMs) {
  ctx.fillStyle = PANEL_BG;
  roundedRect(ctx, PANEL_BOX.x, PANEL_BOX.y, PANEL_BOX.w, PANEL_BOX.h, 16);
  ctx.fill();
  ctx.strokeStyle = 'rgba(99,242,255,0.3)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const x = PANEL_BOX.x + 20;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = GOLD;
  ctx.font = `700 21px ${SERIF}`;
  ctx.fillText('REEF MAP', x, 122);
  const pct = Math.round((run.exploredCount / (run.maze.cols * run.maze.rows)) * 100);
  ctx.textAlign = 'right';
  ctx.fillStyle = TEAL;
  ctx.font = `700 19px ${SANS}`;
  ctx.fillText(`${pct}% charted`, PANEL_BOX.x + PANEL_BOX.w - 20, 122);
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(180,232,245,0.85)';
  ctx.font = `600 14px ${SANS}`;
  ctx.fillText('the map fills in as you swim', x, 146);
  drawMinimap(ctx, run, ui, x + 6, 164, PANEL_BOX.w - 52, 238);

  // Objective checklist.
  let ly = 428;
  ctx.fillStyle = GOLD;
  ctx.font = `700 17px ${SERIF}`;
  ctx.fillText('THE DIVE', x, ly);
  ly += 28;
  const objectives = [
    { done: run.pearlsHeld >= 1, text: `Pearl one ${run.pearlsHeld >= 1 ? '— in the pouch' : '— somewhere in the coral'}` },
    { done: run.pearlsHeld >= 2, text: `Pearl two ${run.pearlsHeld >= 2 ? '— in the pouch' : '— past a wrong turn'}` },
    { done: run.pearlsHeld >= 3, text: `Pearl three ${run.pearlsHeld >= 3 ? '— the seal breaks' : '— the deepest dead end'}` },
    { done: run.finished, text: gateIsOpen(run) ? 'Swim through the Golden Gate!' : 'Then out through the Golden Gate' },
  ];
  ctx.font = `600 15.5px ${SANS}`;
  for (const o of objectives) {
    ctx.fillStyle = o.done ? TEAL : 'rgba(200,238,248,0.92)';
    ctx.fillText(o.done ? '✓' : '○', x, ly);
    ctx.fillText(o.text, x + 24, ly);
    ly += 24;
  }
  // Compass + lantern status.
  const target = drawCompass(ctx, run, x + 40, 566, 27);
  ctx.textAlign = 'left';
  ctx.fillStyle = INK;
  ctx.font = `700 15.5px ${SANS}`;
  ctx.fillText(target.kind === 'gate' ? 'Compass → Golden Gate' : 'Compass → nearest pearl', x + 84, 554);
  ctx.fillStyle = 'rgba(180,232,245,0.9)';
  ctx.font = `600 14.5px ${SANS}`;
  ctx.fillText(run.hasLantern ? 'Lantern lit: wider light' : 'Find the lantern: wider light', x + 84, 579);

  for (const button of panelButtons(run)) {
    const active = button.active;
    ctx.fillStyle = active ? GOLD : 'rgba(10,60,78,0.95)';
    roundedRect(ctx, button.x, button.y, button.w, button.h, 10);
    ctx.fill();
    ctx.strokeStyle = active ? GOLD_DEEP : 'rgba(99,242,255,0.45)';
    ctx.lineWidth = 1.4;
    ctx.stroke();
    ctx.fillStyle = active ? '#3a2708' : INK;
    ctx.textAlign = 'center';
    const label = button.id === 'sound' ? (ui.muted ? 'SOUND OFF (M)' : 'SOUND ON (M)') : button.label;
    const lines = label.split('\n');
    ctx.font = `700 ${lines.length > 1 ? 12.5 : 14.5}px ${SANS}`;
    lines.forEach((line, i) => {
      ctx.fillText(line, button.x + button.w / 2, button.y + button.h / 2 + (i - (lines.length - 1) / 2) * 15 + 1);
    });
    ctx.textAlign = 'left';
  }
}

function drawToast(ctx, run, nowMs) {
  if (!run.toast || nowMs > run.toastUntil) return;
  ctx.save();
  ctx.font = `700 20px ${SANS}`;
  const w = ctx.measureText(run.toast).width + 44;
  const x = MAZE_BOX.x + (MAZE_BOX.w - w) / 2;
  const y = MAZE_BOX.y + MAZE_BOX.h - 58;
  ctx.fillStyle = 'rgba(3,26,38,0.92)';
  roundedRect(ctx, x, y, w, 42, 21);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.fillStyle = '#fff3d8';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(run.toast, x + w / 2, y + 22);
  ctx.restore();
}

function drawBanner(ctx, ui) {
  if (!ui.banner) return;
  ctx.save();
  const y = MAZE_BOX.y + MAZE_BOX.h - 104;
  ctx.fillStyle = 'rgba(2,20,32,0.88)';
  roundedRect(ctx, MAZE_BOX.x + 90, y, MAZE_BOX.w - 180, 84, 16);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = GOLD;
  ctx.font = `700 34px ${SERIF}`;
  ctx.fillText(ui.banner.title, MAZE_BOX.x + MAZE_BOX.w / 2, y + 28);
  ctx.fillStyle = INK;
  ctx.font = `600 19px ${SANS}`;
  ctx.fillText(ui.banner.sub, MAZE_BOX.x + MAZE_BOX.w / 2, y + 62);
  ctx.restore();
}

// Finish tablet: grade medallion, time, steps, best record.
function drawFinishTablet(ctx, run, ui) {
  if (!run.finished) return;
  ctx.save();
  ctx.fillStyle = 'rgba(1,12,20,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 600;
  const h = 452;
  const x = (VIEW_W - w) / 2;
  const y = (VIEW_H - h) / 2 + 18;
  ctx.fillStyle = 'rgba(4,36,50,0.97)';
  roundedRect(ctx, x, y, w, h, 22);
  ctx.fill();
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(99,242,255,0.4)';
  ctx.lineWidth = 1.4;
  roundedRect(ctx, x + 10, y + 10, w - 20, h - 20, 16);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = GOLD;
  ctx.font = `700 44px ${SERIF}`;
  ctx.fillText('THE GATE OPENS', VIEW_W / 2, y + 58);
  ctx.fillStyle = 'rgba(200,240,250,0.92)';
  ctx.font = `600 19px ${SANS}`;
  ctx.fillText('three pearls up, and the ruins let you go', VIEW_W / 2, y + 98);
  const rating = ratingFor(run);
  const medallion = ctx.createRadialGradient(VIEW_W / 2 - 16, y + 150, 8, VIEW_W / 2, y + 172, 62);
  medallion.addColorStop(0, '#ffeeb8');
  medallion.addColorStop(1, '#d9931f');
  ctx.fillStyle = medallion;
  ctx.beginPath();
  ctx.arc(VIEW_W / 2, y + 172, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#8a5c12';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = '#3a2708';
  ctx.font = `700 62px ${SERIF}`;
  ctx.fillText(rating.grade, VIEW_W / 2, y + 176);
  ctx.fillStyle = INK;
  ctx.font = `700 22px ${SANS}`;
  ctx.fillText(rating.word, VIEW_W / 2, y + 252);
  const best = ui.finishInfo && ui.finishInfo.best;
  const rows = [
    ['TIME', formatClock(run.elapsedMs)],
    ['STEPS', `${run.steps}  (shortest route ${run.maze.optimalSteps})`],
    ['BEST', best ? `${formatClock(best.ms)} · ${best.steps} steps${ui.finishInfo.isRecord ? ' · new record!' : ''}` : '—'],
  ];
  let ry = y + 296;
  for (const [label, value] of rows) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(140,225,240,0.95)';
    ctx.font = `700 16px ${SANS}`;
    ctx.fillText(label, VIEW_W / 2 - 64, ry);
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    ctx.font = `700 22px ${SANS}`;
    ctx.fillText(value, VIEW_W / 2 - 28, ry);
    ry += 40;
  }
  ctx.textAlign = 'center';
  ctx.fillStyle = GOLD;
  ctx.font = `700 19px ${SANS}`;
  ctx.fillText('N — new reef      R — dive this reef again      1 / 2 / 3 — depth', VIEW_W / 2, y + h - 34);
  ctx.restore();
}

// One whole frame.
export function drawScene(ctx, run, ui, nowMs) {
  drawDeepBackground(ctx, nowMs);
  drawHudBar(ctx, run, ui, nowMs);
  drawMazeScene(ctx, run, ui, nowMs);
  drawSidePanel(ctx, run, ui, nowMs);
  drawBanner(ctx, ui);
  drawToast(ctx, run, nowMs);
  drawFinishTablet(ctx, run, ui);
}
