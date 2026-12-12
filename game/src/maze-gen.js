// maze-gen.js — seeded coral-ruin maze generation and route maths.
// A maze is a grid of cells; each cell carries a wall bitmask
// (1 north, 2 east, 4 south, 8 west). Generation is a recursive
// backtracker over a mulberry32 stream, so a seed always rebuilds
// the same reef. Pearls are planted in far dead ends off the direct
// route to the gate, so collecting them forces real detours.

export const WALL_NORTH = 1;
export const WALL_EAST = 2;
export const WALL_SOUTH = 4;
export const WALL_WEST = 8;

export const DIRECTIONS = [
  { dx: 0, dy: -1, wall: WALL_NORTH, opposite: WALL_SOUTH, name: 'north' },
  { dx: 1, dy: 0, wall: WALL_EAST, opposite: WALL_WEST, name: 'east' },
  { dx: 0, dy: 1, wall: WALL_SOUTH, opposite: WALL_NORTH, name: 'south' },
  { dx: -1, dy: 0, wall: WALL_WEST, opposite: WALL_EAST, name: 'west' },
];

// Deterministic 32-bit stream: same seed, same maze, every machine.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Stable per-cell hash for decoration (speckles, coral) that must not
// shimmer between frames or differ between screenshot runs.
export function cellHash(x, y, salt) {
  let h = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(salt + 7, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function insideMaze(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

// Open neighbours of a cell, in compass order.
export function openNeighbours(maze, x, y) {
  const walls = maze.walls[cellIndex(maze, x, y)];
  const out = [];
  for (const dir of DIRECTIONS) {
    if (walls & dir.wall) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (insideMaze(maze, nx, ny)) out.push({ x: nx, y: ny, dx: dir.dx, dy: dir.dy });
  }
  return out;
}

export function isOpenBetween(maze, x, y, dx, dy) {
  if (!insideMaze(maze, x + dx, y + dy)) return false;
  const walls = maze.walls[cellIndex(maze, x, y)];
  const dir = DIRECTIONS.find((d) => d.dx === dx && d.dy === dy);
  return dir !== undefined && (walls & dir.wall) === 0;
}

// Breadth-first distances from one cell; -1 where unreachable
// (never happens in a generated maze, which is fully connected).
export function bfsDistances(maze, fromX, fromY) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [cellIndex(maze, fromX, fromY)];
  dist[queue[0]] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    const cx = cur % maze.cols;
    const cy = Math.floor(cur / maze.cols);
    for (const n of openNeighbours(maze, cx, cy)) {
      const ni = cellIndex(maze, n.x, n.y);
      if (dist[ni] === -1) {
        dist[ni] = dist[cur] + 1;
        queue.push(ni);
      }
    }
  }
  return dist;
}

// Shortest cell path from A to B inclusive, or null. Drives click-to-swim.
export function findPath(maze, fromX, fromY, toX, toY) {
  if (!insideMaze(maze, toX, toY)) return null;
  const parent = new Int32Array(maze.cols * maze.rows).fill(-2);
  const start = cellIndex(maze, fromX, fromY);
  const goal = cellIndex(maze, toX, toY);
  parent[start] = -1;
  const queue = [start];
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === goal) break;
    const cx = cur % maze.cols;
    const cy = Math.floor(cur / maze.cols);
    for (const n of openNeighbours(maze, cx, cy)) {
      const ni = cellIndex(maze, n.x, n.y);
      if (parent[ni] === -2) {
        parent[ni] = cur;
        queue.push(ni);
      }
    }
  }
  if (parent[goal] === -2) return null;
  const path = [];
  for (let cur = goal; cur !== -1; cur = parent[cur]) {
    path.push({ x: cur % maze.cols, y: Math.floor(cur / maze.cols) });
  }
  return path.reverse();
}

function carvePassages(cols, rows, random) {
  const walls = new Uint8Array(cols * rows).fill(15);
  const visited = new Uint8Array(cols * rows);
  const stack = [{ x: 0, y: rows - 1 }];
  visited[cellIndex({ cols }, 0, rows - 1)] = 1;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRECTIONS) {
      const nx = cur.x + dir.dx;
      const ny = cur.y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      if (!visited[ny * cols + nx]) options.push({ dir, nx, ny });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const pick = options[Math.floor(random() * options.length)];
    walls[cur.y * cols + cur.x] &= ~pick.dir.wall;
    walls[pick.ny * cols + pick.nx] &= ~pick.dir.opposite;
    visited[pick.ny * cols + pick.nx] = 1;
    stack.push({ x: pick.nx, y: pick.ny });
  }
  return walls;
}

// Knock a few extra walls down so the reef has loops: a wrong turn
// costs steps, but there is usually a second way home.
function braidLoops(maze, random, count) {
  let knocked = 0;
  let guard = count * 40;
  while (knocked < count && guard-- > 0) {
    const x = Math.floor(random() * maze.cols);
    const y = Math.floor(random() * maze.rows);
    const dir = DIRECTIONS[Math.floor(random() * DIRECTIONS.length)];
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (!insideMaze(maze, nx, ny)) continue;
    const i = cellIndex(maze, x, y);
    if ((maze.walls[i] & dir.wall) === 0) continue;
    maze.walls[i] &= ~dir.wall;
    maze.walls[cellIndex(maze, nx, ny)] &= ~dir.opposite;
    knocked++;
  }
}

function deadEndCells(maze) {
  const ends = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (openNeighbours(maze, x, y).length === 1) ends.push({ x, y });
    }
  }
  return ends;
}

// Greedy far-point spread: each next treasure sits far (in maze steps)
// from the start, the gate and the treasures already planted, with a
// bonus for dead ends that sit off the direct start-to-gate route.
function plantTreasures(maze, start, gate, random) {
  const fromStart = bfsDistances(maze, start.x, start.y);
  const fromGate = bfsDistances(maze, gate.x, gate.y);
  const direct = fromStart[cellIndex(maze, gate.x, gate.y)];
  const ends = deadEndCells(maze).filter(
    (c) =>
      !(c.x === start.x && c.y === start.y) &&
      !(c.x === gate.x && c.y === gate.y) &&
      fromStart[cellIndex(maze, c.x, c.y)] >= 7,
  );
  const pool = ends.length >= 6 ? ends : allCells(maze, start, gate);
  const planted = [];
  // Spread and detour both matter, but each is capped: pearls should
  // pull the diver off the direct route, not to opposite corners of
  // the reef in turn, or one dive outstays its welcome.
  const cap = (maze.cols + maze.rows) / 4;
  const scoreOf = (c) => {
    const i = cellIndex(maze, c.x, c.y);
    const detour = fromStart[i] + fromGate[i] - direct; // 0 on the direct route
    let nearest = Math.min(fromStart[i], fromGate[i]);
    for (const p of planted) {
      const d = bfsDistances(maze, p.x, p.y)[i];
      nearest = Math.min(nearest, d);
    }
    return Math.min(nearest, cap) * 1.25 + Math.min(detour, cap) * 1.5 + random() * 7;
  };
  while (planted.length < 4 && pool.length > 0) {
    let best = null;
    let bestScore = -Infinity;
    for (const c of pool) {
      if (planted.some((p) => p.x === c.x && p.y === c.y)) continue;
      const s = scoreOf(c);
      if (s > bestScore) {
        bestScore = s;
        best = c;
      }
    }
    if (!best) break;
    planted.push({ x: best.x, y: best.y });
  }
  return { pearls: planted.slice(0, 3), lantern: planted[3] || null };
}

function allCells(maze, start, gate) {
  const cells = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if ((x === start.x && y === start.y) || (x === gate.x && y === gate.y)) continue;
      cells.push({ x, y });
    }
  }
  return cells;
}

// Shortest possible winning run: start -> every pearl -> gate,
// trying all pearl orders. The finish rating is graded against it.
export function optimalRouteLength(maze, start, pearls, gate) {
  const stops = [start, ...pearls, gate];
  const grids = stops.map((s) => bfsDistances(maze, s.x, s.y));
  const leg = (a, b) => grids[a][cellIndex(maze, stops[b].x, stops[b].y)];
  const orders = [
    [1, 2, 3],
    [1, 3, 2],
    [2, 1, 3],
    [2, 3, 1],
    [3, 1, 2],
    [3, 2, 1],
  ];
  let best = Infinity;
  for (const order of orders) {
    let total = leg(0, order[0]) + leg(order[2], 4);
    total += leg(order[0], order[1]) + leg(order[1], order[2]);
    best = Math.min(best, total);
  }
  return best;
}

// Build one complete reef: passages, loops, start, golden gate,
// three pearls and a lantern, all from the seed alone.
export function generateMaze(cols, rows, seed) {
  const random = mulberry32(seed);
  const maze = { cols, rows, walls: carvePassages(cols, rows, random) };
  braidLoops(maze, random, Math.round(cols * rows * 0.1));
  const start = { x: 0, y: rows - 1 };
  const fromStart = bfsDistances(maze, start.x, start.y);
  let gate = { x: cols - 1, y: 0 };
  let gateDist = -1;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const d = fromStart[cellIndex(maze, x, y)];
      // Farthest cell wins; a small pull toward the far corner breaks ties.
      const pull = (x + (rows - 1 - y)) * 0.01;
      if (d + pull > gateDist) {
        gateDist = d + pull;
        gate = { x, y };
      }
    }
  }
  const { pearls, lantern } = plantTreasures(maze, start, gate, random);
  maze.start = start;
  maze.gate = gate;
  maze.pearls = pearls;
  maze.lantern = lantern;
  maze.optimalSteps = optimalRouteLength(maze, start, pearls, gate);
  return maze;
}
