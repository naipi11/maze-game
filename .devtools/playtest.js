// playtest.js — headless Chromium playtest + screenshot capture for
// Pearldeep Ruins. Serves game/ on a loopback port, drives real
// keyboard/mouse input plus the game's own swim hook for long routes,
// asserts the full loop (move, bump, pearls, sealed gate, finish,
// map filling, depths, seed reproducibility), counts console errors
// and network requests, and writes the four 1280x720 screenshots.
// Run: node .devtools/playtest.js   (needs playwright-core installed
// in .devtools and a Chromium build in the Playwright cache)

import { createServer } from 'node:http';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import { chromium } from 'playwright-core';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const gameRoot = join(repoRoot, 'game');

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const wanted = url.pathname === '/' ? '/index.html' : url.pathname;
  const filePath = normalize(join(gameRoot, wanted));
  if (!filePath.startsWith(gameRoot) || !existsSync(filePath) || !statSync(filePath).isFile()) {
    res.writeHead(404).end('no');
    return;
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' });
  res.end(readFileSync(filePath));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

function findChromium() {
  if (process.env.CHROME_PATH) return process.env.CHROME_PATH;
  const cache = join(homedir(), '.cache', 'ms-playwright');
  for (const name of readdirSync(cache).sort().reverse()) {
    const candidate = join(cache, name, 'chrome-linux64', 'chrome');
    if (name.startsWith('chromium-') && existsSync(candidate)) return candidate;
  }
  throw new Error('no Chromium build found in the Playwright cache');
}

let passed = 0;
let failed = 0;
function check(name, condition, detail) {
  if (condition) {
    passed++;
    console.log(`  ok   ${name}`);
  } else {
    failed++;
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

// Shortest route over a snapshot's wall bitmasks (1N 2E 4S 8W).
function routeDirs(snap, from, to) {
  const dirs = [
    { dx: 0, dy: -1, wall: 1 },
    { dx: 1, dy: 0, wall: 2 },
    { dx: 0, dy: 1, wall: 4 },
    { dx: -1, dy: 0, wall: 8 },
  ];
  const parent = new Map([[`${from.x},${from.y}`, null]]);
  const queue = [from];
  while (queue.length) {
    const cur = queue.shift();
    if (cur.x === to.x && cur.y === to.y) break;
    const walls = snap.walls[cur.y * snap.cols + cur.x];
    for (const d of dirs) {
      if (walls & d.wall) continue;
      const next = { x: cur.x + d.dx, y: cur.y + d.dy };
      if (next.x < 0 || next.y < 0 || next.x >= snap.cols || next.y >= snap.rows) continue;
      const key = `${next.x},${next.y}`;
      if (!parent.has(key)) {
        parent.set(key, { prev: cur, dx: d.dx, dy: d.dy });
        queue.push(next);
      }
    }
  }
  const steps = [];
  let at = to;
  while (parent.get(`${at.x},${at.y}`)) {
    const edge = parent.get(`${at.x},${at.y}`);
    steps.unshift({ dx: edge.dx, dy: edge.dy });
    at = edge.prev;
  }
  return steps;
}

const browser = await chromium.launch({ executablePath: findChromium() });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const consoleErrors = [];
const externalRequests = [];
page.on('console', (msg) => {
  if (msg.type() === 'error') consoleErrors.push(msg.text());
});
page.on('pageerror', (err) => consoleErrors.push(String(err)));
page.on('request', (req) => {
  const url = req.url();
  if (!url.startsWith(base) && !url.startsWith('data:')) externalRequests.push(url);
});

const snap = () => page.evaluate(() => window.__pearldeep.snapshot());
async function waitFor(predicate, label, timeoutMs = 20000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const s = await snap();
    if (predicate(s)) return s;
    await page.waitForTimeout(150);
  }
  throw new Error(`timed out waiting for ${label}`);
}

console.log('Pearldeep Ruins playtest');
await page.goto(`${base}/?seed=1`);
await page.waitForFunction(() => window.__pearldeep);
let s = await snap();
check('loads Coral Reef 21x15 with 3 pearls', s.cols === 21 && s.rows === 15 && s.pearls.length === 3);
check('starts at the start cell, 0 steps, gate sealed', s.player.x === s.start.x && s.player.y === s.start.y && s.steps === 0 && !s.gateOpen);
const exploredAtStart = s.exploredCount;

// Depth switching by panel click, then by number keys.
await page.mouse.click(968, 616); // SHALLOWS button
await page.waitForTimeout(200);
s = await snap();
check('panel click switches to Shallows 15x11', s.difficulty === 'shallows' && s.cols === 15 && s.rows === 11, JSON.stringify(s.difficulty));
await page.keyboard.press('3');
await page.waitForTimeout(200);
s = await snap();
check('key 3 switches to The Abyss 29x21', s.difficulty === 'abyss' && s.cols === 29 && s.rows === 21);
await page.keyboard.press('2');
await page.waitForTimeout(200);
s = await snap();
check('key 2 returns to Coral Reef, seed kept', s.difficulty === 'reef' && s.seed === 1);

// Keyboard swim: one open direction moves, one walled direction bumps.
const startWalls = s.walls[s.player.y * s.cols + s.player.x];
const keyFor = { '0,-1': 'ArrowUp', '1,0': 'ArrowRight', '0,1': 'ArrowDown', '-1,0': 'ArrowLeft' };
const wallBits = [
  { dx: 0, dy: -1, bit: 1 },
  { dx: 1, dy: 0, bit: 2 },
  { dx: 0, dy: 1, bit: 4 },
  { dx: -1, dy: 0, bit: 8 },
];
const openDir = wallBits.find((d) => !(startWalls & d.bit));
const shutDir = wallBits.find((d) => startWalls & d.bit);
await page.keyboard.press(keyFor[`${shutDir.dx},${shutDir.dy}`]);
await page.waitForTimeout(320);
s = await snap();
check('swimming into coral is blocked, no step counted', s.steps === 0 && s.player.x === s.start.x);
await page.keyboard.press(keyFor[`${openDir.dx},${openDir.dy}`]);
s = await waitFor((v) => v.steps === 1, 'keyboard step');
check('arrow key swims one cell and counts the step', s.player.x === s.start.x + openDir.dx && s.player.y === s.start.y + openDir.dy);
check('clock runs after the first stroke', s.elapsedMs > 0, String(s.elapsedMs));

// Click-to-swim to the nearest pearl, real mouse on the canvas.
await page.evaluate(() => window.__pearldeep.newRun('reef', 1));
await page.waitForTimeout(150);
s = await snap();
const cell = Math.min(864 / s.cols, 612 / s.rows);
const ox = 16 + (864 - cell * s.cols) / 2;
const oy = 92 + (612 - cell * s.rows) / 2;
const nearestPearl = [...s.pearls].sort(
  (a, b) => routeDirs(s, s.player, a).length - routeDirs(s, s.player, b).length,
)[0];
await page.mouse.click(ox + (nearestPearl.x + 0.5) * cell, oy + (nearestPearl.y + 0.5) * cell);
s = await waitFor((v) => v.pearlsHeld >= 1, 'click-to-swim pearl', 30000);
check('click-to-swim reaches a pearl and collects it', s.pearlsHeld >= 1 && s.steps > 0);
check('map charted more reef along the way', s.exploredCount > exploredAtStart, `${exploredAtStart} -> ${s.exploredCount}`);

// The sealed gate refuses entry before three pearls.
await page.evaluate(() => window.__pearldeep.newRun('reef', 1));
await page.waitForTimeout(120);
s = await snap();
const gateRoute = routeDirs(s, s.player, s.gate);
const gateEvents = await page.evaluate((dirs) => dirs.map((d) => window.__pearldeep.swim(d.dx, d.dy)), gateRoute);
s = await snap();
check('sealed Golden Gate blocks entry (locked event)', gateEvents[gateEvents.length - 1] === 'locked' && !s.finished);

// Collect every pearl in the best order, then finish through the gate.
await page.evaluate(() => window.__pearldeep.newRun('reef', 1));
await page.waitForTimeout(120);
s = await snap();
const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
let bestOrder = orders[0];
let bestLength = Infinity;
for (const order of orders) {
  let at = s.player;
  let length = 0;
  for (const i of order) {
    length += routeDirs(s, at, s.pearls[i]).length;
    at = s.pearls[i];
  }
  length += routeDirs(s, at, s.gate).length;
  if (length < bestLength) {
    bestLength = length;
    bestOrder = order;
  }
}
let pearlEvents = 0;
for (const i of bestOrder) {
  s = await snap();
  const dirs = routeDirs(s, s.player, s.pearls[i]);
  const events = await page.evaluate((ds) => ds.map((d) => window.__pearldeep.swim(d.dx, d.dy)), dirs);
  pearlEvents += events.filter((e) => e === 'pearl' || e === 'gate-open').length;
}
s = await snap();
check('three pearls collected, gate opens', s.pearlsHeld === 3 && s.gateOpen && pearlEvents === 3, `held=${s.pearlsHeld} events=${pearlEvents}`);
await page.waitForTimeout(350);
const homeDirs = routeDirs(s, s.player, s.gate);
const homeEvents = await page.evaluate((ds) => ds.map((d) => window.__pearldeep.swim(d.dx, d.dy)), homeDirs);
s = await snap();
check('swimming through the open gate finishes the dive', s.finished && homeEvents[homeEvents.length - 1] === 'finish');
check('finish steps match the shortest route', s.steps === s.optimalSteps, `${s.steps} vs optimal ${s.optimalSteps}`);
check('finish clock and map are filled in', s.elapsedMs > 0 && s.exploredCount > exploredAtStart * 3);

// Seeds reproduce; different seeds differ.
const wallsOf = async (seed) => {
  await page.evaluate((sd) => window.__pearldeep.newRun('reef', sd), seed);
  await page.waitForTimeout(80);
  return (await snap()).walls.join(',');
};
check('same seed rebuilds the same maze', (await wallsOf(42)) === (await wallsOf(42)));
check('different seed, different maze', (await wallsOf(42)) !== (await wallsOf(43)));

// Deterministic screenshot scenes, captured as the real renders.
const shotChecks = {
  cover: (v) => v.pearlsHeld === 0 && !v.finished,
  exit: (v) => v.pearlsHeld === 2 && !v.gateOpen,
  map: (v) => v.pearlsHeld === 1 && v.exploredCount > 60 && v.exploredCount < 260,
  finish: (v) => v.finished && v.pearlsHeld === 3,
};
const shotFiles = { cover: '1-cover.jpg', exit: '2-exit.jpg', map: '3-map.jpg', finish: '4-finish.jpg' };
for (const [shot, predicate] of Object.entries(shotChecks)) {
  await page.goto(`${base}/?shot=${shot}&seed=1`);
  await page.waitForFunction(() => window.__pearldeep);
  await page.waitForTimeout(700);
  s = await snap();
  check(`shot=${shot} scene state is honest`, predicate(s), JSON.stringify({ pearls: s.pearlsHeld, steps: s.steps, explored: s.exploredCount, finished: s.finished }));
  const file = join(repoRoot, 'screenshots', shotFiles[shot]);
  await page.screenshot({ path: file, type: 'jpeg', quality: 84 });
  const bytes = statSync(file).size;
  check(`screenshots/${shotFiles[shot]} within 256KiB`, bytes <= 262144, `${bytes} bytes`);
  console.log(`       ${shotFiles[shot]}: ${bytes} bytes`);
}

check('zero console errors', consoleErrors.length === 0, consoleErrors.join(' | '));
check('zero network requests beyond the local game', externalRequests.length === 0, externalRequests.join(' | '));

await browser.close();
server.close();
console.log(`\n${passed}/${passed + failed} checks passed, ${consoleErrors.length} console errors, ${externalRequests.length} external requests`);
process.exit(failed === 0 ? 0 : 1);
