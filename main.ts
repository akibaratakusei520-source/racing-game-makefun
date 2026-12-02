// CINDER LOOP — the hand-in program (Node 22, standard library only).
// It copies this repository's game/ and screenshots/ into the output
// directory and writes /output/dossier.json with the vendored make.fun
// library, exactly as the competition's kit describes. The grader runs it
// twice; both runs must write the same bytes, so nothing here reads the
// clock, the network or anything outside this repository.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { closeSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's own caps, from the kit's RULES.txt: the dossier text is
// capped at 160 KiB, at most 4 screenshots of 256 KiB each, game/ holds
// at most 993 entries and 48 MiB with no path over 1000 bytes.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`main.ts: wrote dossier.json (${dossier.length} bytes)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  for (const line of listRefusals(out)) console.error(`  ${line}`);
  process.exitCode = 1;
}

// ---- a second opinion on what buildDossier refused ----

/** The obvious cap breaks in `out`, so a failed local run says why. */
function listRefusals(dir: string): string[] {
  const found: string[] = [];
  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir)) return ['game/ is missing'];
  let entries = 0;
  let bytes = 0;
  const walk = (path: string, rel: string): void => {
    for (const name of readdirSync(path)) {
      const child = join(path, name);
      const childRel = rel ? `${rel}/${name}` : name;
      entries += 1;
      const st = statSync(child);
      if (st.isDirectory()) walk(child, childRel);
      else bytes += st.size;
      if (Buffer.byteLength(childRel) > GAME_PATH_MAX_BYTES) {
        found.push(`game/${childRel} is over ${GAME_PATH_MAX_BYTES} bytes as a path`);
      }
    }
  };
  walk(gameDir, '');
  if (entries > 993) found.push(`game/ has ${entries} entries (max 993)`);
  if (bytes > 50331648) found.push(`game/ is ${bytes} bytes (max 50331648)`);
  const index = join(gameDir, 'index.html');
  if (!existsSync(index)) found.push('game/index.html is missing');
  else if (statSync(index).size > INDEX_HTML_MAX_BYTES) {
    found.push(`game/index.html is over ${INDEX_HTML_MAX_BYTES} bytes`);
  }
  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir)) {
    found.push('screenshots/ is missing');
    return found;
  }
  const shots = readdirSync(shotsDir).filter((n) => !n.startsWith('.')).sort();
  if (shots.length === 0) found.push('screenshots/ holds no image');
  if (shots.length > Math.min(4, DOSSIER_MAX_IMAGES)) {
    found.push(`screenshots/ has ${shots.length} files (max 4)`);
  }
  for (const name of shots) {
    const size = statSync(join(shotsDir, name)).size;
    if (size > Math.min(262144, DOSSIER_MAX_BYTES)) {
      found.push(`screenshots/${name} is ${size} bytes (max 262144)`);
    }
    // A screenshot is a whole PNG or JPEG: check the magic bytes.
    const fd = openSync(join(shotsDir, name), 'r');
    const head = Buffer.alloc(8);
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
      found.push(`screenshots/${name} is neither a PNG nor a JPEG`);
    }
  }
  return found;
}
