// Ember Ridge GP — make.fun entry program (Node 22, standard library only).
// Hands the game in: copies game/ and screenshots/ from beside this file to
// /output and writes /output/dossier.json with the vendored make.fun
// library, exactly as the kit's starter does. Outside the grader's
// container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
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

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the
// bytes; the others refuse an entry the scorer would refuse (more than 4
// screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of
// game files, in all, or a path under game/ over 1000 bytes).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}

// Read-back check: the dossier just written must parse, name this schema,
// and hold no more text than the cap — a silent short write or a stale
// dossier from an earlier run must fail loudly instead of shipping.
if (process.exitCode !== 1) {
  const written = JSON.parse(readFileSync(join(out, 'dossier.json'), 'utf8')) as {
    schema?: unknown;
    text?: string;
  };
  const textBytes = Buffer.byteLength(written.text ?? '', 'utf8');
  if (written.schema !== 'makefun/dossier/v1' || textBytes > caps.text_max_bytes) {
    console.error(
      `main.ts: dossier.json read-back failed (schema=${String(written.schema)}, text=${textBytes} bytes, cap=${caps.text_max_bytes})`,
    );
    process.exitCode = 1;
  }
}
