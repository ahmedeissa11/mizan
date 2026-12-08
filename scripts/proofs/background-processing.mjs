/**
 * Proof that a long batch does not depend on one HTTP request or on the serverless function's
 * lifetime, and that retries and overlapping requests are idempotent.
 *
 * What it does:
 *   1. uploads a batch of N rows (default 20,000, the product cap) to a running server
 *   2. drives /api/batches/:id/process chunk by chunk, timing every request
 *   3. aborts a few requests mid-flight and then retries, as a dropped client would
 *   4. fires three overlapping requests at once, as two tabs or a double retry would
 *   5. stops driving for a moment and resumes with a fresh client, as a reloaded page would
 *   6. reads the database directly to check every row was scored exactly once
 *
 * Usage: node scripts/proofs/background-processing.mjs [--base URL] [--rows N] [--abort-ms N]
 * Needs a running server (next start) and DATABASE_URL (read from .env.local by default).
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { Client } = require('pg');

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, '..', '..');

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};

const BASE = flag('base', 'http://localhost:3111');
const ROWS = Number(flag('rows', '20000'));
const ABORT_MS = Number(flag('abort-ms', '150'));
const OUT = flag('out', join(repo, 'docs', 'proofs', 'background-processing.json'));

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const env = readFileSync(join(repo, '.env.local'), 'utf8');
  const line = env.split(/\r?\n/).find((l) => l.trim().startsWith('DATABASE_URL='));
  if (!line) throw new Error('DATABASE_URL not found');
  return line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
}

const CLEAN = [
  'الاجتماع اتأجل لبكرة الساعة عشرة الصبح في نفس المكان.',
  'وصلت الشحنة متأخرة يومين والمندوب اعتذر على التأخير.',
  'المشروع محتاج مراجعة تانية قبل ما نبعته للعميل.',
  'سعر التذكرة اتغير بعد الحجز ومحدش بلغنا.',
  'الفريق خلّص التقرير الشهري وسلّمه في الميعاد.'
];
const NOISY = [
  'test test test test test test test test',
  'ممكن نتكلم feature flag و deployment في نفس الرسالة؟',
  'محمد احمد محمد احمد محمد احمد',
  'رقمي 01020304050 واميلي test@example.com كلمني',
  'This line is English only and should be flagged as a script mismatch.'
];

function makeCsv(n) {
  const lines = ['text'];
  for (let i = 0; i < n; i += 1) {
    const pool = i % 5 === 0 ? NOISY : CLEAN;
    const text = `${pool[i % pool.length]} (${i})`;
    lines.push(`"${text.replace(/"/g, '""')}"`);
  }
  return lines.join('\n');
}

async function upload(csv) {
  const form = new FormData();
  form.append('kind', 'text');
  form.append('file', new Blob([csv], { type: 'text/csv' }), 'proof-batch.csv');
  const res = await fetch(`${BASE}/api/batches`, { method: 'POST', body: form });
  if (!res.ok) throw new Error(`upload failed: ${res.status} ${await res.text()}`);
  return res.json();
}

async function progress(id) {
  const res = await fetch(`${BASE}/api/batches?ids=${id}`);
  const data = await res.json();
  const batch = data.batches?.[0];
  return { status: batch?.status, processed: batch?.processedRows, total: batch?.totalRows, passRate: batch?.passRate };
}

const timeline = [];
const record = (event, extra = {}) => {
  const entry = { at: new Date().toISOString(), event, ...extra };
  timeline.push(entry);
  console.log(JSON.stringify(entry));
};

const startedAt = Date.now();
const uploaded = await upload(makeCsv(ROWS));
const id = uploaded.id;
record('uploaded', { id, rows: uploaded.total });

let requests = 0;
let aborts = 0;
let longest = 0;
let stoppedEarly = false;

async function callProcess({ abortAfterMs } = {}) {
  const controller = new AbortController();
  const timer = abortAfterMs ? setTimeout(() => controller.abort(), abortAfterMs) : null;
  const t0 = Date.now();
  try {
    const res = await fetch(`${BASE}/api/batches/${id}/process`, { method: 'POST', signal: controller.signal });
    const data = await res.json();
    const ms = Date.now() - t0;
    requests += 1;
    longest = Math.max(longest, ms);
    return { ok: res.ok, data, ms };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

for (let i = 0; ; i += 1) {
  const abortThis = i < 3;
  let result;
  try {
    result = await callProcess({ abortAfterMs: abortThis ? ABORT_MS : undefined });
  } catch (error) {
    aborts += 1;
    const after = await progress(id);
    record('client_aborted', { chunk: i, error: String(error.name || error), progressAfterAbort: after });
    continue;
  }
  if (!result.ok) {
    record('request_error', { chunk: i, data: result.data });
    break;
  }
  record('chunk', { chunk: i, ms: result.ms, ...result.data });
  if (result.data.status !== 'processing') break;

  if (i === 4) {
    const burst = await Promise.all([callProcess(), callProcess(), callProcess()]);
    record('overlap', {
      results: burst.map((b) => ({ status: b.data.status, processed: b.data.processed, total: b.data.total, ms: b.ms }))
    });
  }

  if (i === 7 && !stoppedEarly) {
    stoppedEarly = true;
    const paused = await progress(id);
    record('paused', { note: 'stopped driving the loop, as a closed tab would', progress: paused });
    await new Promise((resolve) => setTimeout(resolve, 2000));
    const resumed = await progress(id);
    record('resumed', { note: 'new client picks up from the stored progress', progress: resumed });
  }
}

const elapsed = Number(((Date.now() - startedAt) / 1000).toFixed(1));
const final = await progress(id);

const client = new Client({ connectionString: databaseUrl() });
await client.connect();
const db = await client.query(
  `SELECT count(*)::int AS rows,
          count(DISTINCT idx)::int AS distinct_idx,
          count(*) FILTER (WHERE verdict = 'pending')::int AS pending,
          count(*) FILTER (WHERE verdict = 'pass')::int AS pass,
          count(*) FILTER (WHERE verdict = 'fail')::int AS fail
   FROM batch_rows WHERE batch_id = $1`,
  [id]
);
const batchRow = await client.query('SELECT total_rows, processed_rows, row_count, pass_count, fail_count, status FROM batches WHERE id = $1', [id]);
await client.end();

const summary = {
  base: BASE,
  batchId: id,
  uploadedRows: uploaded.total,
  elapsedSeconds: elapsed,
  requests,
  longestRequestMs: longest,
  clientAborts: aborts,
  finalProgress: final,
  database: db.rows[0],
  batchRow: batchRow.rows[0],
  checks: {
    everyRowScoredOnce: db.rows[0].distinct_idx === db.rows[0].rows && db.rows[0].pending === 0,
    countsAddUp: db.rows[0].pass + db.rows[0].fail === db.rows[0].rows,
    processedNeverExceededTotal: timeline.every((e) => e.processed === undefined || e.processed <= e.total),
    batchFinished: final.status === 'ready',
    longestRequestUnderLimit: longest < 60000,
    multipleRequestsNeeded: requests > 1
  }
};
summary.passed = Object.values(summary.checks).every(Boolean);

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ summary, timeline }, null, 2) + '\n');
console.log('\n' + JSON.stringify(summary, null, 2));
