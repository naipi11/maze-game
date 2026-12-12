// state.js — one dive's rules: movement, pearls, the locked golden
// gate, explored-map memory, timing, steps and the finish rating.
// Pure logic with no drawing, so the playtest can drive it directly.

import { generateMaze, isOpenBetween, cellIndex } from './maze-gen.js';

export const DIFFICULTIES = [
  { id: 'shallows', label: 'SHALLOWS', cols: 15, rows: 11, blurb: 'a gentle first reef' },
  { id: 'reef', label: 'CORAL REEF', cols: 21, rows: 15, blurb: 'the classic dive' },
  { id: 'abyss', label: 'THE ABYSS', cols: 29, rows: 21, blurb: 'deep, dark, long' },
];

export const PEARLS_TO_OPEN = 3;
export const BASE_VISION = 3.4;
export const LANTERN_VISION = 5.2;

export function difficultyById(id) {
  return DIFFICULTIES.find((d) => d.id === id) || DIFFICULTIES[1];
}

// Fresh run on a seeded reef. The clock waits for the first step.
export function createRun(difficultyId, seed) {
  const difficulty = difficultyById(difficultyId);
  const maze = generateMaze(difficulty.cols, difficulty.rows, seed);
  const run = {
    difficulty,
    seed,
    maze,
    player: { x: maze.start.x, y: maze.start.y, facing: 1 },
    pearls: maze.pearls.map((p) => ({ x: p.x, y: p.y, taken: false })),
    lantern: maze.lantern ? { x: maze.lantern.x, y: maze.lantern.y, taken: false } : null,
    pearlsHeld: 0,
    hasLantern: false,
    steps: 0,
    startedAt: null,
    finishedAt: null,
    elapsedMs: 0,
    finished: false,
    explored: new Uint8Array(maze.cols * maze.rows),
    exploredCount: 0,
    toast: '',
    toastUntil: 0,
    gateHintShown: false,
  };
  markExplored(run);
  return run;
}

export function visionRadius(run) {
  return run.hasLantern ? LANTERN_VISION : BASE_VISION;
}

// Everything inside the diver's light joins the map, for good.
export function markExplored(run) {
  const radius = visionRadius(run);
  const r = Math.ceil(radius);
  for (let y = run.player.y - r; y <= run.player.y + r; y++) {
    for (let x = run.player.x - r; x <= run.player.x + r; x++) {
      if (x < 0 || y < 0 || x >= run.maze.cols || y >= run.maze.rows) continue;
      const dx = x - run.player.x;
      const dy = y - run.player.y;
      if (dx * dx + dy * dy > radius * radius) continue;
      const i = cellIndex(run.maze, x, y);
      if (!run.explored[i]) {
        run.explored[i] = 1;
        run.exploredCount++;
      }
    }
  }
}

export function gateIsOpen(run) {
  return run.pearlsHeld >= PEARLS_TO_OPEN;
}

export function say(run, message, nowMs, holdMs) {
  run.toast = message;
  run.toastUntil = nowMs + (holdMs || 2600);
}

// Try to swim one cell. Returns an event word the caller turns into
// sound and sparkle: 'step', 'bump', 'locked', 'pearl', 'lantern',
// 'gate-open' or 'finish'. Blocked swims never count as steps.
export function attemptStep(run, dx, dy, nowMs) {
  if (run.finished) return 'done';
  if (dx !== 0) run.player.facing = dx;
  const nx = run.player.x + dx;
  const ny = run.player.y + dy;
  if (!isOpenBetween(run.maze, run.player.x, run.player.y, dx, dy)) return 'bump';
  const atGate = nx === run.maze.gate.x && ny === run.maze.gate.y;
  if (atGate && !gateIsOpen(run)) {
    const missing = PEARLS_TO_OPEN - run.pearlsHeld;
    say(run, `The Golden Gate is sealed — ${missing} pearl${missing === 1 ? '' : 's'} still sleep${missing === 1 ? 's' : ''} in the reef`, nowMs, 3000);
    return 'locked';
  }
  if (run.startedAt === null) run.startedAt = nowMs;
  run.player.x = nx;
  run.player.y = ny;
  run.steps++;
  markExplored(run);
  const pearl = run.pearls.find((p) => !p.taken && p.x === nx && p.y === ny);
  if (pearl) {
    pearl.taken = true;
    run.pearlsHeld++;
    if (gateIsOpen(run)) {
      say(run, 'Third pearl! The Golden Gate swings open', nowMs, 3400);
      return 'gate-open';
    }
    say(run, `Pearl ${run.pearlsHeld} of ${PEARLS_TO_OPEN} — the reef keeps ${PEARLS_TO_OPEN - run.pearlsHeld} more`, nowMs);
    return 'pearl';
  }
  if (run.lantern && !run.lantern.taken && run.lantern.x === nx && run.lantern.y === ny) {
    run.lantern.taken = true;
    run.hasLantern = true;
    markExplored(run);
    say(run, 'Lantern lit — your light reaches further now', nowMs, 3200);
    return 'lantern';
  }
  if (atGate) {
    run.finished = true;
    run.finishedAt = nowMs;
    run.elapsedMs = run.startedAt === null ? 0 : nowMs - run.startedAt;
    return 'finish';
  }
  return 'step';
}

// Live clock for the HUD; frozen once the gate is crossed.
export function elapsedNow(run, nowMs) {
  if (run.finished) return run.elapsedMs;
  if (run.startedAt === null) return 0;
  return Math.max(0, nowMs - run.startedAt);
}

export function formatClock(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

// S/A/B/C against the shortest possible pearl-and-gate route:
// dead ends and wrong turns are the cost being graded.
export function ratingFor(run) {
  const ratio = run.steps / Math.max(1, run.maze.optimalSteps);
  if (ratio <= 1.18) return { grade: 'S', word: 'Flawless dive' };
  if (ratio <= 1.45) return { grade: 'A', word: 'Sure-finned' };
  if (ratio <= 1.9) return { grade: 'B', word: 'Reef-wise' };
  return { grade: 'C', word: 'Home at last' };
}

// Compass target: nearest unclaimed pearl, then the gate itself.
export function compassTarget(run) {
  let best = null;
  let bestDist = Infinity;
  for (const p of run.pearls) {
    if (p.taken) continue;
    const d = Math.hypot(p.x - run.player.x, p.y - run.player.y);
    if (d < bestDist) {
      bestDist = d;
      best = { x: p.x, y: p.y, kind: 'pearl' };
    }
  }
  if (best) return best;
  return { x: run.maze.gate.x, y: run.maze.gate.y, kind: 'gate' };
}

const BEST_KEY_PREFIX = 'pearldeep-best-';

export function loadBest(difficultyId) {
  try {
    const raw = localStorage.getItem(BEST_KEY_PREFIX + difficultyId);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed.ms === 'number' && typeof parsed.steps === 'number') return parsed;
  } catch (err) {
    return null;
  }
  return null;
}

// Store a finish if it beats the reef's record; report whether it did.
export function saveBestIfBetter(run) {
  const previous = loadBest(run.difficulty.id);
  const entry = { ms: run.elapsedMs, steps: run.steps };
  if (previous && previous.ms <= entry.ms) return { best: previous, isRecord: false };
  try {
    localStorage.setItem(BEST_KEY_PREFIX + run.difficulty.id, JSON.stringify(entry));
  } catch (err) {
    // Private mode: the dive still counts, the record just cannot stay.
  }
  return { best: entry, isRecord: true };
}
