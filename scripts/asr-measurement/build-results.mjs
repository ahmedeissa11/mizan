/**
 * Builds the published numbers from the raw score files:
 *   data/fleurs-ar-eg.json          (what /measurement/fleurs-ar-eg/ renders)
 *   scripts/asr-measurement/results.csv (one row per run)
 *
 * Inputs: selection40.json plus the score-*.json files written by score.mjs.
 * Usage: node scripts/asr-measurement/build-results.mjs
 */
import { readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');

const selection = JSON.parse(readFileSync(join(here, 'selection40.json'), 'utf8'));

const RUNS = [
  {
    source: 'score-small40.json',
    key: 'small',
    model: 'whisper-small',
    quantization: 'q8',
    environment: 'Node 22, transformers.js 4.3.2, 2 GB sandbox'
  },
  {
    source: 'score-base40.json',
    key: 'base',
    model: 'whisper-base',
    quantization: 'q8',
    environment: 'Node 22, transformers.js 4.3.2, 2 GB sandbox'
  },
  {
    source: 'score-turbo12.json',
    key: 'turbo',
    model: 'whisper-large-v3-turbo',
    quantization: 'q4',
    environment: 'Chrome/WASM, transformers.js 4.3.2, cloud browser (12 clips only)'
  }
];

const runs = RUNS.map((r) => {
  const path = join(here, r.source);
  const s = JSON.parse(readFileSync(path, 'utf8'));
  return {
    model: r.model,
    quantization: r.quantization,
    clips: s.clips,
    audioSeconds: s.audioSeconds,
    refWords: s.refWords,
    wer: s.wer,
    cer: s.cer,
    environment: r.environment,
    measuredAt: statSync(path).mtime.toISOString().slice(0, 10),
    source: r.source,
    key: r.key,
    rows: s.rows
  };
});

const perClip = new Map();
for (const run of runs) {
  for (const row of run.rows) {
    const entry = perClip.get(row.file) ?? {};
    entry[run.key] = { wer: row.wer, cer: row.cer };
    perClip.set(row.file, entry);
  }
}

const clips = selection.map((c) => {
  const s = perClip.get(c.file) ?? {};
  return {
    id: c.id,
    file: c.file,
    seconds: c.seconds,
    reference: c.raw,
    small: s.small ?? null,
    base: s.base ?? null,
    turbo: s.turbo ?? null
  };
});

const small = runs.find((r) => r.key === 'small');
const data = {
  corpus: 'FLEURS',
  config: 'ar_eg',
  split: 'test',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  sourceUrl: 'https://huggingface.co/datasets/google/fleurs',
  paperUrl: 'https://arxiv.org/abs/2205.12446',
  audioInRepo: false,
  selection:
    'أول 40 مقطع في مجموعة الاختبار طولهم بين 4 و9 ثواني، مرتبين بأرقام الملفات، من غير أي اختيار يدوي',
  totals: {
    clips: clips.length,
    audioSeconds: Number(clips.reduce((sum, c) => sum + c.seconds, 0).toFixed(1)),
    refWords: small.refWords
  },
  runs: runs.map(({ key, rows, ...rest }) => rest),
  clips
};

mkdirSync(join(repo, 'data'), { recursive: true });
writeFileSync(join(repo, 'data', 'fleurs-ar-eg.json'), JSON.stringify(data, null, 1) + '\n');

const header = 'model,quantization,clips,audio_seconds,ref_words,wer_pct,cer_pct,environment,measured_at,source_file';
const lines = data.runs.map((r) =>
  [r.model, r.quantization, r.clips, r.audioSeconds, r.refWords, r.wer, r.cer, `"${r.environment}"`, r.measuredAt, r.source].join(',')
);
writeFileSync(join(here, 'results.csv'), [header, ...lines].join('\n') + '\n');

console.log(JSON.stringify({ clips: data.totals.clips, audioSeconds: data.totals.audioSeconds, refWords: data.totals.refWords, runs: data.runs.map((r) => `${r.model} ${r.quantization}: ${r.wer}/${r.cer} on ${r.clips}`) }, null, 1));
