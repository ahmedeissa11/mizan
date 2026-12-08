/**
 * Scores a transcription run against its reference transcripts.
 * Usage: node scripts/asr-measurement/score.mjs <results.json> <model-id>
 * Requires lib/wer.ts compiled: npx tsc lib/wer.ts --outDir /tmp/werjs --module es2022 --target es2022
 */
import { readFileSync } from 'node:fs';
import { wordErrorRate, charErrorRate, pct } from '/tmp/werjs/wer.js';

const results = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const refs = new Map(JSON.parse(readFileSync(process.argv[4] ?? '/tmp/fleurs/selection.json', 'utf8')).map((c) => [c.file, c.raw]));

let wErr = 0;
let wRef = 0;
let cErr = 0;
let cRef = 0;
const rows = results.map((r) => {
  const ref = refs.get(r.file) ?? '';
  const w = wordErrorRate(ref, r.hypothesis);
  const c = charErrorRate(ref, r.hypothesis);
  wErr += w.errors;
  wRef += w.ref;
  cErr += c.errors;
  cRef += c.ref;
  return { file: r.file, refWords: w.ref, wer: pct(w.rate), cer: pct(c.rate), audioSeconds: r.audioSeconds };
});

console.log(
  JSON.stringify(
    {
      model: process.argv[3] ?? 'unknown',
      clips: rows.length,
      audioSeconds: Number(rows.reduce((s, r) => s + (r.audioSeconds ?? 0), 0).toFixed(1)),
      refWords: wRef,
      wer: pct(wErr / wRef),
      cer: pct(cErr / cRef),
      rows
    },
    null,
    2
  )
);
