/**
 * Downloads the FLEURS ar_eg test audio and extracts the 40 clips this repo measures,
 * converted to 16 kHz mono 16-bit PCM (what the measurement runs used).
 *
 * The audio is not stored in this repository (see DATA_CARD.md). This script is how you
 * get it back: it pulls the public archive from the corpus host, nothing is re-hosted.
 *
 * Usage: node scripts/asr-measurement/fetch-clips.mjs [outDir]
 * Default outDir: asr-audio/fleurs-ar-eg (gitignored). Needs curl or node fetch, tar, ffmpeg.
 */
import { readFileSync, mkdirSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const outDir = resolve(process.argv[2] ?? join(repo, 'asr-audio', 'fleurs-ar-eg'));
const work = join(outDir, '.download');
const archive = join(work, 'test.tar.gz');
const ARCHIVE_URL = 'https://huggingface.co/datasets/google/fleurs/resolve/main/data/ar_eg/audio/test.tar.gz';

const clips = JSON.parse(readFileSync(join(here, 'selection40.json'), 'utf8'));

mkdirSync(work, { recursive: true });

if (!existsSync(archive)) {
  console.log(`downloading ${ARCHIVE_URL}`);
  execFileSync('curl', ['-L', '--fail', '-o', archive, ARCHIVE_URL], { stdio: 'inherit' });
}

const missing = clips.filter((c) => !existsSync(join(work, 'test', c.file)));
if (missing.length) {
  console.log(`extracting ${missing.length} clip(s) from the archive`);
  execFileSync('tar', ['-xzf', archive, '-C', work], { stdio: 'inherit' });
}

let written = 0;
for (const clip of clips) {
  const src = join(work, 'test', clip.file);
  const dst = join(outDir, clip.file);
  if (!existsSync(src)) throw new Error(`clip missing from the archive: ${clip.file}`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', src, '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', dst], {
    stdio: 'inherit'
  });
  written += 1;
}

rmSync(work, { recursive: true, force: true });
console.log(`${written} clips ready in ${outDir}`);
