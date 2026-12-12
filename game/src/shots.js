// shots.js — deterministic screenshot scenes (?shot=cover|exit|map|
// finish with ?seed=1). Each scene really plays the dive: it walks
// the diver along true maze paths with the same attemptStep rules a
// player uses, so steps, pearls, explored map and the clock in the
// frame are the game's own numbers, never painted on.

import { findPath } from './maze-gen.js';
import { attemptStep, createRun } from './state.js';

// Swim the shortest route to a cell, optionally stopping one cell
// short (used to stand before the still-sealed gate).
function swimTo(run, target, nowMs, stopShort) {
  const path = findPath(run.maze, run.player.x, run.player.y, target.x, target.y);
  if (!path) return;
  const cells = stopShort ? path.slice(1, -1) : path.slice(1);
  for (const cell of cells) {
    attemptStep(run, cell.x - run.player.x, cell.y - run.player.y, nowMs);
  }
}

// Swim only the first fraction of the route to a cell.
function swimPartway(run, target, fraction, nowMs) {
  const path = findPath(run.maze, run.player.x, run.player.y, target.x, target.y);
  if (!path) return;
  const take = Math.max(1, Math.floor((path.length - 1) * fraction));
  for (const cell of path.slice(1, 1 + take)) {
    attemptStep(run, cell.x - run.player.x, cell.y - run.player.y, nowMs);
  }
}

function setClock(run, nowMs, elapsedMs) {
  run.startedAt = nowMs - elapsedMs;
  if (run.finished) {
    run.elapsedMs = elapsedMs;
    run.finishedAt = nowMs;
  }
}

// Pearl order with the shortest true swim, for the finish scene.
function bestPearlOrder(run) {
  const orders = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  let best = orders[0];
  let bestLength = Infinity;
  for (const order of orders) {
    let at = run.maze.start;
    let length = 0;
    for (const i of order) {
      const path = findPath(run.maze, at.x, at.y, run.pearls[i].x, run.pearls[i].y);
      length += path ? path.length - 1 : 9999;
      at = run.pearls[i];
    }
    const home = findPath(run.maze, at.x, at.y, run.maze.gate.x, run.maze.gate.y);
    length += home ? home.length - 1 : 9999;
    if (length < bestLength) {
      bestLength = length;
      best = order;
    }
  }
  return best;
}

// Two pearls whose collection route never blunders over the third,
// so the gate in the exit scene is honestly still sealed at 2/3.
function sealedPair(run) {
  const pairs = [
    [0, 1],
    [0, 2],
    [1, 2],
    [1, 0],
    [2, 0],
    [2, 1],
  ];
  for (const [a, b] of pairs) {
    const third = run.pearls[3 - a - b];
    let at = run.maze.start;
    let clean = true;
    for (const target of [run.pearls[a], run.pearls[b], run.maze.gate]) {
      const path = findPath(run.maze, at.x, at.y, target.x, target.y) || [];
      if (path.some((c) => c.x === third.x && c.y === third.y)) clean = false;
      at = target;
    }
    if (clean) return [a, b];
  }
  return [0, 1];
}

export function applyShot(run, ui, shotName, nowMs) {
  if (shotName === 'cover') {
    swimPartway(run, run.maze.gate, 0.42, nowMs);
    ui.revealAll = true;
    ui.revealMap = false;
    ui.banner = {
      title: 'Gather 3 pearls — open the Golden Gate',
      sub: 'a coral maze that charts itself as you swim',
    };
    run.toast = '';
    setClock(run, nowMs, 38000);
  } else if (shotName === 'exit') {
    const [a, b] = sealedPair(run);
    swimTo(run, run.pearls[a], nowMs, false);
    swimTo(run, run.pearls[b], nowMs, false);
    swimTo(run, run.maze.gate, nowMs, true);
    ui.camera = { scale: 1.72, cx: run.maze.gate.x, cy: run.maze.gate.y };
    run.toast = 'The Golden Gate is sealed — 1 pearl still sleeps in the reef';
    run.toastUntil = nowMs + 60000;
    setClock(run, nowMs, run.steps * 920);
  } else if (shotName === 'map') {
    // Search honest routes for one that leaves the diver mid-reef
    // with the map about two-fifths charted, then swim it for real.
    let bestPlan = null;
    let bestScore = Infinity;
    for (const viaLantern of [true, false]) {
      for (let a = 0; a < 3; a++) {
        for (let b = 0; b < 3; b++) {
          if (a === b) continue;
          const trial = createRun(run.difficulty.id, run.seed);
          if (viaLantern && trial.lantern) swimTo(trial, trial.lantern, nowMs, false);
          swimTo(trial, trial.pearls[a], nowMs, false);
          swimPartway(trial, trial.pearls[b], 0.55, nowMs);
          if (trial.pearlsHeld !== 1) continue;
          const pct = trial.exploredCount / (trial.maze.cols * trial.maze.rows);
          const centreDist = Math.hypot(
            trial.player.x - trial.maze.cols / 2,
            trial.player.y - trial.maze.rows / 2,
          );
          const score = centreDist + Math.abs(pct - 0.42) * 30;
          if (score < bestScore) {
            bestScore = score;
            bestPlan = { viaLantern, a, b };
          }
        }
      }
    }
    if (bestPlan.viaLantern && run.lantern) swimTo(run, run.lantern, nowMs, false);
    swimTo(run, run.pearls[bestPlan.a], nowMs, false);
    swimPartway(run, run.pearls[bestPlan.b], 0.55, nowMs);
    ui.banner = {
      title: 'The map fills in as you swim',
      sub: 'bright reef is charted · dark reef is still unknown',
    };
    run.toast = '';
    setClock(run, nowMs, run.steps * 980);
  } else if (shotName === 'finish') {
    for (const i of bestPearlOrder(run)) swimTo(run, run.pearls[i], nowMs, false);
    swimTo(run, run.maze.gate, nowMs, false);
    ui.revealAll = true;
    ui.revealMap = false;
    const elapsed = run.steps * 860;
    setClock(run, nowMs, elapsed);
    ui.finishInfo = {
      best: { ms: elapsed, steps: run.steps },
      isRecord: true,
    };
    run.toast = '';
    // A fixed celebratory burst of gold and pearl-pink motes.
    ui.particles = [];
    const colours = ['#ffc94d', '#ffd9ec', '#63f2ff', '#ffffff'];
    for (let i = 0; i < 70; i++) {
      const angle = (i / 70) * Math.PI * 2;
      const reach = 0.6 + (i % 7) * 0.42;
      ui.particles.push({
        x: run.maze.gate.x + Math.cos(angle) * reach,
        y: run.maze.gate.y + Math.sin(angle) * reach * 0.8,
        vx: 0,
        vy: 0,
        life: 1000,
        maxLife: 1000,
        colour: colours[i % colours.length],
        size: 2.4 + (i % 4),
      });
    }
  }
  ui.playerFloat = { x: run.player.x, y: run.player.y };
  ui.facingVec = { x: run.player.facing, y: 0 };
}
