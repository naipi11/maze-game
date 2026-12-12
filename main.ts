// main.ts — hand-in program for Pearldeep Ruins. Copies the static
// game and its screenshots into the output directory (the grader's
// /output, or $MAKEFUN_OUTPUT_DIR locally) and writes dossier.json
// with the kit library, byte for byte the way the scorer rebuilds it.

import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR || '/output';

// Copy a directory tree in sorted order so two runs write identical
// bytes in an identical layout, whatever the filesystem hands back.
function copyTree(fromDir: string, toDir: string): number {
  mkdirSync(toDir, { recursive: true });
  let copied = 0;
  const names = readdirSync(fromDir).sort();
  for (const name of names) {
    const from = join(fromDir, name);
    const to = join(toDir, name);
    if (statSync(from).isDirectory()) {
      copied += copyTree(from, to);
    } else {
      copyFileSync(from, to);
      copied++;
    }
  }
  return copied;
}

function handIn(): void {
  mkdirSync(outputDir, { recursive: true });
  // Clear only what this program owns, so a stale file from an older
  // local run can never ride along into the dossier.
  for (const owned of ['game', 'screenshots', 'dossier.json']) {
    const target = join(outputDir, owned);
    if (existsSync(target)) rmSync(target, { recursive: true, force: true });
  }
  const gameFiles = copyTree(join(repoRoot, 'game'), join(outputDir, 'game'));
  const shotFiles = copyTree(join(repoRoot, 'screenshots'), join(outputDir, 'screenshots'));
  const dossier = buildDossier(outputDir, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  });
  writeFileSync(join(outputDir, 'dossier.json'), dossier);
  console.log(`Pearldeep Ruins handed in: ${gameFiles} game files, ${shotFiles} screenshots, dossier ${dossier.length} bytes -> ${outputDir}`);
}

handIn();
