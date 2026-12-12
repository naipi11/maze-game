// main.js — boots Pearldeep Ruins, runs the frame loop, turns input
// intents into swims (held keys, click-to-swim pathfinding, swipes),
// animates the diver between cells, spawns sparkle and wires sound.

import { createRun, attemptStep, say, saveBestIfBetter, gateIsOpen, elapsedNow } from './state.js';
import { findPath } from './maze-gen.js';
import { drawScene, mazeGeometry, panelButtons, VIEW_W, VIEW_H } from './render.js';
import { attachInput } from './input.js';
import { createAudioBank } from './audio.js';
import { applyShot } from './shots.js';

const STEP_MS = 138;
const SHOT_CLOCK_MS = 184000; // frozen, flattering animation phase

const canvas = document.getElementById('reef');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') || '', 10);
const startSeed = Number.isFinite(seedParam) ? seedParam : 1 + Math.floor(Math.random() * 999999);
const startDifficulty = params.get('difficulty') || 'reef';

const audio = createAudioBank();
let run = createRun(startDifficulty, startSeed);
const ui = {
  revealAll: false,
  camera: null,
  banner: null,
  finishInfo: null,
  muted: false,
  playerFloat: { x: run.player.x, y: run.player.y },
  facingVec: { x: 1, y: 0 },
  particles: [],
  pathCells: [],
};
let swimAnim = null; // {fromX, fromY, toX, toY, startedAt}
let bumpAnim = null; // {dx, dy, startedAt}
let pathQueue = []; // cells left on a click-to-swim route
let queuedDirection = null; // one tapped stroke waiting its turn
let lastBumpAt = -Infinity;

function resetUiForRun() {
  ui.revealAll = false;
  ui.camera = null;
  ui.banner = null;
  ui.finishInfo = null;
  ui.playerFloat = { x: run.player.x, y: run.player.y };
  ui.facingVec = { x: 1, y: 0 };
  ui.particles = [];
  ui.pathCells = [];
  swimAnim = null;
  bumpAnim = null;
  pathQueue = [];
  queuedDirection = null;
}

function startRun(difficultyId, seed, greeting) {
  run = createRun(difficultyId, seed);
  resetUiForRun();
  if (greeting) say(run, greeting, performance.now(), 4200);
}

function burst(cellX, cellY, colours, count, spread) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = (0.4 + Math.random()) * spread;
    ui.particles.push({
      x: cellX,
      y: cellY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.35,
      life: 650 + Math.random() * 550,
      maxLife: 1100,
      colour: colours[i % colours.length],
      size: 2 + Math.random() * 3.4,
    });
  }
}

// One swim attempt with its sound, sparkle and animation.
function swim(dx, dy, nowMs) {
  const fromX = run.player.x;
  const fromY = run.player.y;
  const event = attemptStep(run, dx, dy, nowMs);
  ui.facingVec = { x: dx, y: dy };
  if (event === 'bump' || event === 'locked') {
    if (nowMs - lastBumpAt > 170) {
      if (event === 'locked') audio.locked();
      else audio.bump();
      lastBumpAt = nowMs;
    }
    bumpAnim = { dx, dy, startedAt: nowMs };
    pathQueue = [];
    ui.pathCells = [];
    return event;
  }
  swimAnim = { fromX, fromY, toX: run.player.x, toY: run.player.y, startedAt: nowMs };
  if (event === 'pearl') {
    audio.pearl();
    burst(run.player.x, run.player.y, ['#ffd9ec', '#ffffff', '#ff9fd0'], 26, 1.6);
  } else if (event === 'gate-open') {
    audio.gateOpen();
    burst(run.player.x, run.player.y, ['#ffc94d', '#ffd9ec', '#ffffff'], 40, 2);
    burst(run.maze.gate.x, run.maze.gate.y, ['#ffc94d', '#fff3c4'], 34, 1.8);
  } else if (event === 'lantern') {
    audio.lantern();
    burst(run.player.x, run.player.y, ['#ffcf6e', '#fff3c4'], 24, 1.4);
  } else if (event === 'finish') {
    audio.finish();
    ui.finishInfo = saveBestIfBetter(run);
    burst(run.maze.gate.x, run.maze.gate.y, ['#ffc94d', '#ffd9ec', '#63f2ff', '#ffffff'], 90, 2.6);
    pathQueue = [];
    ui.pathCells = [];
  } else {
    audio.swim();
  }
  return event;
}

// Click-to-swim: chart a true shortest route and follow it cell by
// cell, so steps and the clock count exactly as keyboard play does.
function swimToCell(cellX, cellY) {
  if (run.finished) return false;
  const path = findPath(run.maze, run.player.x, run.player.y, cellX, cellY);
  if (!path || path.length < 2) return false;
  pathQueue = path.slice(1);
  ui.pathCells = path;
  queuedDirection = null;
  return true;
}

function handleAction(action) {
  if (action.startsWith('difficulty:')) {
    const id = action.slice('difficulty:'.length);
    if (id !== run.difficulty.id) {
      audio.click();
      startRun(id, run.seed, `${run.difficulty.label} — same seed, new depth`);
      say(run, 'Find 3 pearls, then swim out the Golden Gate', performance.now(), 4200);
    }
  } else if (action === 'new-dive') {
    audio.click();
    startRun(run.difficulty.id, 1 + Math.floor(Math.random() * 999999), 'A fresh reef — find 3 pearls');
  } else if (action === 'restart') {
    audio.click();
    startRun(run.difficulty.id, run.seed, 'Same reef again — beat your steps');
  } else if (action === 'sound') {
    ui.muted = audio.toggleMute();
    if (!ui.muted) audio.click();
  }
}

const input = attachInput(canvas, {
  onGesture() {
    audio.wake();
  },
  onDirection(dx, dy) {
    pathQueue = [];
    ui.pathCells = [];
    queuedDirection = { dx, dy };
  },
  onSwipe(dx, dy) {
    pathQueue = [];
    ui.pathCells = [];
    queuedDirection = { dx, dy };
  },
  onAction: handleAction,
  onTap(px, py) {
    for (const button of panelButtons(run)) {
      if (px >= button.x && px <= button.x + button.w && py >= button.y && py <= button.y + button.h) {
        handleAction(button.id);
        return;
      }
    }
    const geo = mazeGeometry(run, ui);
    const cellX = Math.floor((px - geo.ox) / geo.cell);
    const cellY = Math.floor((py - geo.oy) / geo.cell);
    if (cellX >= 0 && cellY >= 0 && cellX < run.maze.cols && cellY < run.maze.rows) {
      swimToCell(cellX, cellY);
    }
  },
});

// Advance movement, particles and the diver's drawn position.
function update(nowMs, dtMs) {
  if (swimAnim) {
    const t = Math.min(1, (nowMs - swimAnim.startedAt) / STEP_MS);
    const ease = t * t * (3 - 2 * t);
    ui.playerFloat = {
      x: swimAnim.fromX + (swimAnim.toX - swimAnim.fromX) * ease,
      y: swimAnim.fromY + (swimAnim.toY - swimAnim.fromY) * ease,
    };
    if (t >= 1) swimAnim = null;
  } else if (bumpAnim) {
    const t = (nowMs - bumpAnim.startedAt) / 190;
    if (t >= 1) {
      bumpAnim = null;
      ui.playerFloat = { x: run.player.x, y: run.player.y };
    } else {
      const push = Math.sin(t * Math.PI) * 0.16;
      ui.playerFloat = { x: run.player.x + bumpAnim.dx * push, y: run.player.y + bumpAnim.dy * push };
    }
  } else if (!shotName && !run.finished) {
    if (pathQueue.length > 0) {
      const next = pathQueue[0];
      const event = swim(next.x - run.player.x, next.y - run.player.y, nowMs);
      if (event !== 'bump' && event !== 'locked') {
        pathQueue.shift();
        ui.pathCells = [{ x: run.player.x, y: run.player.y }, ...pathQueue];
      }
    } else if (queuedDirection) {
      const { dx, dy } = queuedDirection;
      queuedDirection = null;
      swim(dx, dy, nowMs);
    } else {
      const held = input.heldDirection();
      if (held) swim(held.dx, held.dy, nowMs);
    }
  }
  for (const p of ui.particles) {
    p.life -= dtMs;
    p.x += (p.vx * dtMs) / 1000;
    p.y += (p.vy * dtMs) / 1000;
    p.vy -= dtMs / 2600; // motes drift upward like bubbles
  }
  ui.particles = ui.particles.filter((p) => p.life > 0);
}

if (shotName) {
  applyShot(run, ui, shotName, SHOT_CLOCK_MS);
} else {
  say(run, 'Find 3 pearls, then swim out the Golden Gate', performance.now(), 4600);
}

let previousFrameAt = performance.now();
function frame() {
  const realNow = performance.now();
  const dtMs = Math.min(80, realNow - previousFrameAt);
  previousFrameAt = realNow;
  const nowMs = shotName ? SHOT_CLOCK_MS : realNow;
  if (!shotName) update(nowMs, dtMs);
  drawScene(ctx, run, ui, nowMs);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// A small honest handle for the headless playtest: read the state,
// or drive the same swim and click-to-swim paths a player uses.
window.__pearldeep = {
  snapshot() {
    return {
      difficulty: run.difficulty.id,
      seed: run.seed,
      cols: run.maze.cols,
      rows: run.maze.rows,
      player: { x: run.player.x, y: run.player.y },
      start: { ...run.maze.start },
      gate: { ...run.maze.gate },
      pearls: run.pearls.map((p) => ({ x: p.x, y: p.y, taken: p.taken })),
      lantern: run.lantern ? { ...run.lantern } : null,
      pearlsHeld: run.pearlsHeld,
      gateOpen: gateIsOpen(run),
      steps: run.steps,
      elapsedMs: elapsedNow(run, performance.now()),
      finished: run.finished,
      exploredCount: run.exploredCount,
      optimalSteps: run.maze.optimalSteps,
      walls: Array.from(run.maze.walls),
    };
  },
  swim(dx, dy) {
    return swim(dx, dy, performance.now());
  },
  swimToCell,
  newRun(difficultyId, seed) {
    startRun(difficultyId, seed, '');
  },
};
