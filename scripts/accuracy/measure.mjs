/**
 * Measures per-check precision, recall and F1 against a hand-labelled sample.
 *
 * Ground truth is scripts/accuracy/labelled-sample.json: for each row, the list of check ids a
 * careful reviewer would say should fire (empty list = the row is clean). Labels were made by reading
 * the row, not by looking at the checker's output.
 *
 * A check counts as "fired" on a row when the pipeline reported at least one finding with that check id.
 *
 * Usage: node scripts/accuracy/measure.mjs [--base URL] [--sample PATH] [--out PATH]
 * Needs a running server (next start) and the same Postgres the server uses.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const BASE = flag('base', 'http://localhost:3111');
const SAMPLE = flag('sample', join(here, 'labelled-sample.json'));
const OUT = flag('out', join(repo, 'docs', 'proofs', 'check-accuracy.json'));

const sample = JSON.parse(readFileSync(SAMPLE, 'utf8'));
const jsonl = sample.map((row) => JSON.stringify({ text: row.text })).join('\n');

const form = new FormData();
form.append('kind', 'text');
form.append('file', new Blob([jsonl], { type: 'application/jsonl' }), 'labelled-sample.jsonl');
const upload = await fetch(`${BASE}/api/batches`, { method: 'POST', body: form });
if (!upload.ok) throw new Error(`upload failed: ${upload.status} ${await upload.text()}`);
const { id } = await upload.json();

for (;;) {
  const res = await fetch(`${BASE}/api/batches/${id}/process`, { method: 'POST' });
  const data = await res.json();
  if (!res.ok) throw new Error(`process failed: ${JSON.stringify(data)}`);
  if (data.status !== 'processing') break;
}

const batch = await (await fetch(`${BASE}/api/batches/${id}`)).json();
const byIdx = new Map(batch.rows.map((row) => [row.index, row]));

const checks = new Set();
for (const row of sample) for (const c of row.expect) checks.add(c);
for (const row of batch.rows) for (const f of row.findings ?? []) checks.add(f.check);

const stats = {};
const rows = [];
for (const check of [...checks].sort()) {
  stats[check] = { tp: 0, fp: 0, fn: 0, tn: 0 };
}

sample.forEach((row, idx) => {
  const result = byIdx.get(idx);
  const fired = new Set((result?.findings ?? []).map((f) => f.check));
  const expected = new Set(row.expect);
  for (const check of checks) {
    const s = stats[check];
    const want = expected.has(check);
    const got = fired.has(check);
    if (want && got) s.tp += 1;
    else if (!want && got) s.fp += 1;
    else if (want && !got) s.fn += 1;
    else s.tn += 1;
  }
  rows.push({
    id: row.id,
    expected: [...expected].sort(),
    fired: [...fired].sort(),
    codes: (result?.findings ?? []).map((f) => f.code),
    missed: [...expected].filter((c) => !fired.has(c)),
    spurious: [...fired].filter((c) => !expected.has(c))
  });
});

const table = Object.entries(stats).map(([check, s]) => {
  const precision = s.tp + s.fp ? s.tp / (s.tp + s.fp) : null;
  const recall = s.tp + s.fn ? s.tp / (s.tp + s.fn) : null;
  const f1 = precision !== null && recall !== null && precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : null;
  return {
    check,
    positives: s.tp + s.fn,
    tp: s.tp,
    fp: s.fp,
    fn: s.fn,
    precision: precision === null ? null : Number(precision.toFixed(3)),
    recall: recall === null ? null : Number(recall.toFixed(3)),
    f1: f1 === null ? null : Number(f1.toFixed(3))
  };
});

const result = {
  measuredAt: new Date().toISOString(),
  base: BASE,
  batchId: id,
  sampleSize: sample.length,
  labelledBy: 'single annotator (the agent), labels written from the row text before running the checker',
  table,
  rows
};

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify(result, null, 2) + '\n');
console.table(table.map(({ check, positives, tp, fp, fn, precision, recall, f1 }) => ({ check, positives, tp, fp, fn, precision, recall, f1 })));
console.log(JSON.stringify({ batchId: id, sampleSize: sample.length, missed: rows.filter((r) => r.missed.length).map((r) => ({ id: r.id, missed: r.missed })), spurious: rows.filter((r) => r.spurious.length).map((r) => ({ id: r.id, spurious: r.spurious })) }, null, 2));
