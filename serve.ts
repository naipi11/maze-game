// serve.ts — tiny static server for local play: `node serve.ts`
// then open http://localhost:8080. Serves only game/, nothing else.

import { createServer } from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const gameRoot = join(dirname(fileURLToPath(import.meta.url)), 'game');
const port = Number(process.env.PORT || 8080);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
};

const server = createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  const wanted = url.pathname === '/' ? '/index.html' : url.pathname;
  const filePath = normalize(join(gameRoot, wanted));
  if (!filePath.startsWith(gameRoot)) {
    res.writeHead(403).end('outside the reef');
    return;
  }
  try {
    if (!statSync(filePath).isFile()) throw new Error('not a file');
    const body = readFileSync(filePath);
    res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' });
    res.end(body);
  } catch {
    res.writeHead(404).end('not in this reef');
  }
});

server.listen(port, () => {
  console.log(`Pearldeep Ruins at http://localhost:${port}/  (Ctrl+C to surface)`);
});
