// BotArena entrypoint (Node 22, standard library only).
//
// Hands the entry in: copies game/ (the static browser app, no build step,
// no network) and screenshots/ (real captures of the running app) from
// beside this file to /output, then writes /output/dossier.json with
// make.fun's vendored game library, unchanged.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// The app itself is game/index.html plus game/src/{duel-engine,bots,app}.js
// and style.css: plain files, opened directly, zero network requests.

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The gate's own caps: dossier text, screenshot count/size, game file caps.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('BotArena: wrote game/, screenshots/ and dossier.json to ' + out);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error('BotArena dossier refused: ' + err.message);
  process.exitCode = 1;
}
