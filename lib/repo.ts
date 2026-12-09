import { randomUUID } from 'node:crypto';
import { getPool, ensureSchema } from './db';
import { analyzeBatch, analyzeRow, applyBatchChecks, buildRowResults, detectBatchMode, type RowCore } from './checks';
import { scoreRow, summarize } from './checks/score';
import { recomputeStats } from './recompute';
import { codesOf, rowMatches, verifyPlan } from './verify';
import { DEMO_ROWS } from './demo';
import type { BatchMode, BatchResult, BatchSummary, Finding, RowMetrics, RowResult } from './types';

export const DEMO_BATCH_ID = 'demo';
/** Rows processed per request. Keeps every request well inside the serverless time limit. */
export const CHUNK_SIZE = 400;

export type BatchStatus = 'processing' | 'ready' | 'failed';

export interface BatchRecord {
  id: string;
  createdAt: string;
  kind: 'text' | 'audio';
  sourceName: string;
  rowCount: number;
  passCount: number;
  failCount: number;
  /** Rows waiting on a human: neither counted as a pass nor as a failure. */
  reviewCount: number;
  passRate: number;
  mode: BatchMode;
  summary: BatchSummary | null;
  isDemo: boolean;
  ownerId: string | null;
  status: BatchStatus;
  totalRows: number;
  processedRows: number;
  error: string | null;
  /** 'recomputing' while a review edit is waiting for the batch statistics to be rebuilt. */
  statsState: 'ready' | 'recomputing';
  statsUpdatedAt: string | null;
  statsVersion: number;
  /** Rows the parser dropped before scoring (blank trailing lines, malformed JSONL). */
  skippedRows: number;
  /** Rows checked a second time in the verification stage; only these are safe to show. */
  verifiedRows: number;
  verifyStartedAtMs: number | null;
  skippedNote: string | null;
}

export interface BatchWithRows extends BatchRecord {
  rows: RowResult[];
}

export interface ChunkResult {
  status: BatchStatus;
  processed: number;
  total: number;
  passRate: number | null;
}

const BATCH_COLUMNS = `id, created_at, kind, source_name, row_count, pass_count, fail_count, review_count, pass_rate,
  summary, is_demo, owner_id, status, total_rows, processed_rows, error, stats_state, stats_updated_at, stats_version,
  skipped_rows, skipped_note, mode, verified_rows, verify_started_at, verify_drift`;

function mapBatch(b: Record<string, unknown>): BatchRecord {
  return {
    id: String(b.id),
    createdAt: new Date(b.created_at as string).toISOString(),
    kind: b.kind as 'text' | 'audio',
    sourceName: String(b.source_name),
    rowCount: Number(b.row_count),
    passCount: Number(b.pass_count),
    failCount: Number(b.fail_count),
    reviewCount: Number(b.review_count ?? 0),
    passRate: Number(b.pass_rate),
    mode: ((b.mode as string) === 'words' ? 'words' : 'sentences') as BatchMode,
    summary: (b.summary as BatchSummary) ?? null,
    isDemo: Boolean(b.is_demo),
    ownerId: (b.owner_id as string | null) ?? null,
    status: ((b.status as BatchStatus) ?? 'ready'),
    totalRows: Number(b.total_rows ?? b.row_count ?? 0),
    processedRows: Number(b.processed_rows ?? 0),
    error: (b.error as string | null) ?? null,
    statsState: ((b.stats_state as string) === 'recomputing' ? 'recomputing' : 'ready') as 'ready' | 'recomputing',
    statsUpdatedAt: b.stats_updated_at ? new Date(b.stats_updated_at as string).toISOString() : null,
    statsVersion: Number(b.stats_version ?? 0),
    verifiedRows: Number(b.verified_rows ?? 0),
    verifyStartedAtMs: b.verify_started_at ? new Date(b.verify_started_at as string).getTime() : null,
    skippedRows: Number(b.skipped_rows ?? 0),
    skippedNote: (b.skipped_note as string | null) ?? null
  };
}

/** Whole batch in one write. Used by the audio path and the seeded demo. */
/**
 * Brings a batch's stored statistics up to date when a review edit left them
 * marked stale. Used by readers that have no UI to show a processing state
 * (the PDF report), so they never publish the pre-edit numbers.
 */
export async function refreshBatchStats(id: string): Promise<boolean> {
  const full = await getBatch(id).catch(() => null);
  if (!full || full.statsState !== 'recomputing') return false;
  const stats = recomputeStats(full.rows, full.kind);
  const result = await getPool().query(
    `UPDATE batches
        SET summary = $2::jsonb, pass_count = $3, fail_count = $4, pass_rate = $5, row_count = $6,
            review_count = $8, stats_state = 'ready', stats_updated_at = now()
      WHERE id = $1 AND stats_version = $7`,
    [id, JSON.stringify(stats.summary), stats.summary.pass, stats.summary.fail, stats.summary.passRate, stats.rows, full.statsVersion, stats.summary.review]
  );
  return Boolean(result.rowCount);
}

export async function saveBatch(
  result: BatchResult,
  isDemo = false,
  id?: string,
  ownerId: string | null = null,
  mode: BatchMode = 'sentences'
): Promise<string> {
  await ensureSchema();
  const batchId = id ?? randomUUID().replace(/-/g, '');
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO batches (id, kind, source_name, row_count, pass_count, fail_count, review_count, pass_rate, summary,
        is_demo, owner_id, status, total_rows, processed_rows, mode)
       VALUES ($1,$2,$3,$4,$5,$6,$11,$7,$8,$9,$10,'ready',$4,$4,$12)
       ON CONFLICT (id) DO NOTHING`,
      [
        batchId,
        result.kind,
        result.sourceName,
        result.summary.total,
        result.summary.pass,
        result.summary.fail,
        result.summary.passRate,
        JSON.stringify(result.summary),
        isDemo,
        ownerId,
        result.summary.review,
        mode
      ]
    );
    await insertRows(client, batchId, result.rows.map((row) => ({
      idx: row.index,
      text: row.text,
      score: row.score,
      verdict: row.verdict,
      findings: row.findings,
      metrics: row.metrics,
      audioFile: row.audioFileName ?? null
    })));
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return batchId;
}

type RowInsert = {
  idx: number;
  text: string;
  score: number;
  verdict: string;
  findings: Finding[];
  metrics: RowMetrics | Record<string, never>;
  audioFile: string | null;
};

async function insertRows(client: { query: (sql: string, values?: unknown[]) => Promise<unknown> }, batchId: string, rows: RowInsert[]) {
  const step = 500;
  for (let start = 0; start < rows.length; start += step) {
    const slice = rows.slice(start, start + step);
    await client.query(
      `INSERT INTO batch_rows (batch_id, idx, text, score, verdict, findings, metrics, audio_file)
       SELECT $1, u.idx, u.text, u.score, u.verdict, u.findings::jsonb, u.metrics::jsonb, u.audio_file
       FROM unnest($2::int[], $3::text[], $4::int[], $5::text[], $6::text[], $7::text[], $8::text[])
         AS u(idx, text, score, verdict, findings, metrics, audio_file)
       ON CONFLICT (batch_id, idx) DO NOTHING`,
      [
        batchId,
        slice.map((r) => r.idx),
        slice.map((r) => r.text),
        slice.map((r) => r.score),
        slice.map((r) => r.verdict),
        slice.map((r) => JSON.stringify(r.findings)),
        slice.map((r) => JSON.stringify(r.metrics)),
        slice.map((r) => r.audioFile)
      ]
    );
  }
}

/** Creates a text batch in `processing` state with every row stored and unscored. */
export async function createTextJob(
  texts: string[],
  sourceName: string,
  ownerId: string | null,
  skipped: { rows: number; note: string | null } = { rows: 0, note: null }
): Promise<string> {
  await ensureSchema();
  const batchId = randomUUID().replace(/-/g, '');
  // Decided from the rows themselves and stored on the batch, so the user sees which mode the
  // batch is in and can change it, instead of the rule being invisible.
  const mode = detectBatchMode(texts);
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO batches (id, kind, source_name, row_count, pass_count, fail_count, pass_rate, summary, is_demo,
        owner_id, status, total_rows, processed_rows, skipped_rows, skipped_note, mode)
       VALUES ($1,'text',$2,$3,0,0,0,'{}'::jsonb,false,$4,'processing',$3,0,$5,$6,$7)`,
      [batchId, sourceName, texts.length, ownerId, skipped.rows, skipped.note, mode]
    );
    await insertRows(client, batchId, texts.map((text, idx) => ({
      idx,
      text,
      score: 0,
      verdict: 'pending',
      findings: [],
      metrics: {},
      audioFile: null
    })));
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
  return batchId;
}

export async function getBatchMeta(id: string): Promise<BatchRecord | null> {
  await ensureSchema();
  const res = await getPool().query(`SELECT ${BATCH_COLUMNS} FROM batches WHERE id = $1`, [id]);
  if (!res.rowCount) return null;
  return mapBatch(res.rows[0]);
}

export interface RowQuery {
  offset: number;
  limit: number;
  verdict?: 'fail' | 'pass' | 'review';
  check?: string | null;
}

function rowFilter(batchId: string, query: RowQuery): { where: string; values: unknown[] } {
  const clauses = ["batch_id = $1", "verdict <> 'pending'"];
  const values: unknown[] = [batchId];
  if (query.verdict) {
    values.push(query.verdict);
    clauses.push(`verdict = $${values.length}::text`);
  }
  if (query.check) {
    values.push(query.check);
    clauses.push(`EXISTS (SELECT 1 FROM jsonb_array_elements(findings) f WHERE f->>'code' = $${values.length}::text)`);
  }
  return { where: clauses.join(' AND '), values };
}

/** One page of rows, plus how many rows match the same filter. */
export async function getBatchRows(
  batchId: string,
  query: RowQuery
): Promise<{ rows: RowResult[]; total: number }> {
  await ensureSchema();
  const pool = getPool();
  const { where, values } = rowFilter(batchId, query);
  const countRes = await pool.query(`SELECT count(*)::int AS total FROM batch_rows WHERE ${where}`, values);
  const rowsRes = await pool.query(
    `SELECT idx, text, corrected_text, rescore_score, rescore_verdict, rescore_findings, excluded, score, verdict, findings, metrics, audio_file
     FROM batch_rows WHERE ${where} ORDER BY idx ASC LIMIT $${values.length + 1}::int OFFSET $${values.length + 2}::int`,
    [...values, query.limit, query.offset]
  );
  const rows: RowResult[] = rowsRes.rows.map((r) => ({
    index: r.idx,
    text: r.text,
    correctedText: r.corrected_text ?? null,
    rescoreScore: r.rescore_score ?? null,
    rescoreVerdict: (r.rescore_verdict as 'pass' | 'fail' | null) ?? null,
    rescoreFindings: r.rescore_findings ?? null,
    excluded: Boolean(r.excluded),
    score: r.score,
    verdict: r.verdict,
    findings: r.findings,
    metrics: r.metrics,
    audioFileName: r.audio_file ?? undefined
  }));
  return { rows, total: Number(countRes.rows[0]?.total ?? 0) };
}

export async function getBatch(id: string): Promise<BatchWithRows | null> {
  const meta = await getBatchMeta(id);
  if (!meta) return null;
  const rowsRes = await getPool().query(
    `SELECT idx, text, corrected_text, rescore_score, rescore_verdict, rescore_findings, excluded, score, verdict, findings, metrics, audio_file
     FROM batch_rows WHERE batch_id = $1 AND verdict <> 'pending' ORDER BY idx ASC`,
    [id]
  );
  const rows: RowResult[] = rowsRes.rows.map((r) => ({
    index: r.idx,
    text: r.text,
    correctedText: r.corrected_text ?? null,
    rescoreScore: r.rescore_score ?? null,
    rescoreVerdict: (r.rescore_verdict as 'pass' | 'fail' | null) ?? null,
    rescoreFindings: r.rescore_findings ?? null,
    excluded: Boolean(r.excluded),
    score: r.score,
    verdict: r.verdict,
    findings: r.findings,
    metrics: r.metrics,
    audioFileName: r.audio_file ?? undefined
  }));
  return { ...meta, rows };
}

/** Processes at most one chunk, then finalizes the batch when the last row is done. */
export async function runChunk(batchId: string): Promise<ChunkResult> {
  const meta = await getBatchMeta(batchId);
  if (!meta) throw new Error('الدفعة مش موجودة.');
  if (meta.status !== 'processing') {
    return { status: meta.status, processed: meta.processedRows, total: meta.totalRows, passRate: meta.passRate };
  }

  const pending = await getPool().query(
    `SELECT idx, text, audio_file FROM batch_rows
     WHERE batch_id = $1 AND verdict = 'pending' ORDER BY idx ASC LIMIT $2`,
    [batchId, CHUNK_SIZE]
  );

  if (!pending.rowCount) {
    await finalizeBatch(batchId);
    const done = await getBatchMeta(batchId);
    return { status: done?.status ?? 'ready', processed: done?.processedRows ?? 0, total: done?.totalRows ?? 0, passRate: done?.passRate ?? null };
  }

  const results = pending.rows.map((row) => {
    const core = analyzeRow({ text: row.text, fileName: row.audio_file ?? undefined }, meta.kind, meta.mode);
    const scored = scoreRow(core.findings);
    return { idx: row.idx as number, score: scored.score, verdict: scored.verdict, findings: core.findings, metrics: core.metrics };
  });

  await getPool().query(
    `UPDATE batch_rows AS br
     SET score = u.score, verdict = u.verdict, findings = u.findings::jsonb, metrics = u.metrics::jsonb
     FROM unnest($2::int[], $3::int[], $4::text[], $5::text[], $6::text[])
       AS u(idx, score, verdict, findings, metrics)
     WHERE br.batch_id = $1 AND br.idx = u.idx`,
    [
      batchId,
      results.map((r) => r.idx),
      results.map((r) => r.score),
      results.map((r) => r.verdict),
      results.map((r) => JSON.stringify(r.findings)),
      results.map((r) => JSON.stringify(r.metrics))
    ]
  );

  // Progress is derived from the rows themselves, never incremented. A retried, duplicated or
  // overlapping request writes the same verdicts and therefore the same count, so no chunk can be
  // counted twice and processed_rows can never pass total_rows.
  const counted = await getPool().query(
    `UPDATE batches b
     SET processed_rows = pending.done, last_progress_at = now()
     FROM (
       SELECT count(*) FILTER (WHERE verdict <> 'pending')::int AS done,
              count(*) FILTER (WHERE verdict = 'pending')::int AS remaining
       FROM batch_rows WHERE batch_id = $1
     ) AS pending
     WHERE b.id = $1
     RETURNING b.processed_rows, b.total_rows, pending.remaining`,
    [batchId]
  );
  const processed = Number(counted.rows[0]?.processed_rows ?? 0);
  const total = Number(counted.rows[0]?.total_rows ?? meta.totalRows);
  const remaining = Number(counted.rows[0]?.remaining ?? 0);

  // Finalize only when no row is left unscored. The report and the summary read verdict <> 'pending',
  // so closing the batch while a row was still pending would drop that row from the counts.
  if (remaining === 0) {
    await finalizeBatch(batchId);
    const done = await getBatchMeta(batchId);
    return { status: done?.status ?? 'ready', processed: done?.processedRows ?? processed, total, passRate: done?.passRate ?? null };
  }

  return { status: 'processing', processed, total, passRate: null };
}

/**
 * Keeps processing chunks until the batch is done or the time budget is nearly spent,
 * so a 20,000-row upload no longer waits for a browser tab to stay open and poll.
 */
export async function runChunks(batchId: string, budgetMs = 50_000): Promise<ChunkResult> {
  const started = Date.now();
  let result = await runChunk(batchId);
  while (result.status === 'processing' && Date.now() - started < budgetMs) {
    result = await runChunk(batchId);
  }
  return result;
}

/**
 * Every stored row, including one the worker never scored. The export must be lossless:
 * a row that was not scored is exported with its verdict, never silently left out.
 */
export async function getBatchRowsForExport(id: string): Promise<{ meta: BatchRecord; rows: RowResult[] } | null> {
  const meta = await getBatchMeta(id);
  if (!meta) return null;
  const rowsRes = await getPool().query(
    `SELECT idx, text, corrected_text, rescore_score, rescore_verdict, rescore_findings, excluded, score, verdict, findings, metrics, audio_file
     FROM batch_rows WHERE batch_id = $1 ORDER BY idx ASC`,
    [id]
  );
  const rows: RowResult[] = rowsRes.rows.map((r) => ({
    index: r.idx,
    text: r.text,
    correctedText: r.corrected_text ?? null,
    rescoreScore: r.rescore_score ?? null,
    rescoreVerdict: (r.rescore_verdict as 'pass' | 'fail' | null) ?? null,
    rescoreFindings: r.rescore_findings ?? null,
    excluded: Boolean(r.excluded),
    score: r.score,
    verdict: r.verdict,
    findings: r.findings,
    metrics: r.metrics,
    audioFileName: r.audio_file ?? undefined
  }));
  return { meta, rows };
}

/** Batch level checks over every row, then the summary and the final counts. */
export async function finalizeBatch(batchId: string): Promise<void> {
  const meta = await getBatchMeta(batchId);
  if (!meta) throw new Error('الدفعة مش موجودة.');
  const res = await getPool().query(
    `SELECT idx, text, score, verdict, findings, metrics, audio_file
     FROM batch_rows WHERE batch_id = $1 ORDER BY idx ASC`,
    [batchId]
  );

  const cores: RowCore[] = res.rows.map((r) => ({
    text: r.text,
    fileName: r.audio_file ?? undefined,
    findings: r.findings,
    metrics: r.metrics
  }));

  const changed = applyBatchChecks(cores);
  const rows = buildRowResults(cores);
  const summary = summarize(rows, meta.kind);

  if (changed.size > 0) {
    const picked = [...changed].sort((a, b) => a - b).map((i) => rows[i]).filter(Boolean);
    await getPool().query(
      `UPDATE batch_rows AS br
       SET score = u.score, verdict = u.verdict, findings = u.findings::jsonb, metrics = u.metrics::jsonb
       FROM unnest($2::int[], $3::int[], $4::text[], $5::text[], $6::text[])
         AS u(idx, score, verdict, findings, metrics)
       WHERE br.batch_id = $1 AND br.idx = u.idx`,
      [
        batchId,
        picked.map((r) => r.index),
        picked.map((r) => r.score),
        picked.map((r) => r.verdict),
        picked.map((r) => JSON.stringify(r.findings)),
        picked.map((r) => JSON.stringify(r.metrics))
      ]
    );
  }

  await getPool().query(
    `UPDATE batches
     SET status = 'ready', row_count = $2, pass_count = $3, fail_count = $4, pass_rate = $5,
         summary = $6::jsonb, processed_rows = $2, review_count = $7,
         verified_rows = 0, verify_started_at = NULL, verify_drift = 0
     WHERE id = $1`,
    [batchId, summary.total, summary.pass, summary.fail, summary.passRate, JSON.stringify(summary), summary.review]
  );
}

/**
 * Switches a batch between sentence mode and word-list mode. Every row is re-checked,
 * because whether a one-word row needs a human depends on the mode. The rows are re-read
 * from the database rather than from a cached copy, and the batch is finalized afterwards,
 * so the batch-level checks and the three counts stay consistent with the new verdicts.
 */
export async function setBatchMode(
  batchId: string,
  mode: BatchMode
): Promise<{ ok: boolean; reason?: 'missing' | 'audio' | 'demo' }> {
  await ensureSchema();
  if (batchId === DEMO_BATCH_ID) return { ok: false, reason: 'demo' };
  const meta = await getBatchMeta(batchId);
  if (!meta) return { ok: false, reason: 'missing' };
  // An audio row's findings include measurements taken from the file, so a mode switch
  // (which only changes how a one-token text row is judged) is not offered for it.
  if (meta.kind !== 'text') return { ok: false, reason: 'audio' };

  await getPool().query('UPDATE batches SET mode = $2 WHERE id = $1', [batchId, mode]);
  const res = await getPool().query('SELECT idx, text FROM batch_rows WHERE batch_id = $1 ORDER BY idx ASC', [batchId]);
  const result = analyzeBatch(
    res.rows.map((row) => ({ text: String(row.text) })),
    'text',
    meta.sourceName,
    mode
  );
  await getPool().query(
    `UPDATE batch_rows AS br
     SET score = u.score, verdict = u.verdict, findings = u.findings::jsonb, metrics = u.metrics::jsonb
     FROM unnest($2::int[], $3::int[], $4::text[], $5::text[], $6::text[])
       AS u(idx, score, verdict, findings, metrics)
     WHERE br.batch_id = $1 AND br.idx = u.idx`,
    [
      batchId,
      result.rows.map((row) => row.index),
      result.rows.map((row) => row.score),
      result.rows.map((row) => row.verdict),
      result.rows.map((row) => JSON.stringify(row.findings)),
      result.rows.map((row) => JSON.stringify(row.metrics))
    ]
  );
  await finalizeBatch(batchId);
  return { ok: true };
}

export async function listBatches(ids: string[]): Promise<BatchRecord[]> {
  if (ids.length === 0) return [];
  await ensureSchema();
  const res = await getPool().query(
    `SELECT ${BATCH_COLUMNS} FROM batches WHERE id = ANY($1::text[]) ORDER BY created_at DESC LIMIT 20`,
    [ids]
  );
  return res.rows.map(mapBatch);
}

export async function listBatchesByOwner(ownerId: string, limit = 50): Promise<BatchRecord[]> {
  await ensureSchema();
  const res = await getPool().query(
    `SELECT ${BATCH_COLUMNS} FROM batches WHERE owner_id = $1 AND status <> 'failed'
     ORDER BY created_at DESC LIMIT $2`,
    [ownerId, limit]
  );
  return res.rows.map(mapBatch);
}

export async function claimBatch(batchId: string, ownerId: string): Promise<boolean> {
  await ensureSchema();
  const res = await getPool().query(
    'UPDATE batches SET owner_id = $2 WHERE id = $1 AND owner_id IS NULL RETURNING id',
    [batchId, ownerId]
  );
  return Boolean(res.rowCount);
}

/** Idempotent: the seeded demo batch always exists at a fixed id. */
export async function ensureDemoBatch(): Promise<string> {
  await ensureSchema();
  const existing = await getPool().query('SELECT id FROM batches WHERE id = $1', [DEMO_BATCH_ID]);
  if (existing.rowCount && existing.rowCount > 0) return DEMO_BATCH_ID;
  const result = analyzeBatch(DEMO_ROWS.map((text) => ({ text })), 'text', 'demo-batch-arabic.csv');
  await saveBatch(result, true, DEMO_BATCH_ID);
  return DEMO_BATCH_ID;
}

export interface ReviewStats {
  rows: number;
  pass: number;
  review: number;
  avgScore: number;
  excluded: number;
  changed: number;
}

/**
 * Batch numbers as they stand after review work: excluded rows drop out and a
 * re-checked row uses its new verdict. Reads the rows, so the dashboard can
 * never disagree with what the explorer shows.
 */
export async function reviewStats(ids: string[]): Promise<Map<string, ReviewStats>> {
  const out = new Map<string, ReviewStats>();
  if (!ids.length) return out;
  await ensureSchema();
  const res = await getPool().query(
    `SELECT batch_id,
            count(*) FILTER (WHERE NOT excluded)::int AS rows,
            count(*) FILTER (WHERE NOT excluded AND coalesce(rescore_verdict, verdict) = 'pass')::int AS pass,
            count(*) FILTER (WHERE NOT excluded AND coalesce(rescore_verdict, verdict) = 'review')::int AS review,
            count(*) FILTER (WHERE excluded)::int AS excluded,
            count(*) FILTER (WHERE coalesce(rescore_verdict, verdict) <> verdict)::int AS changed,
            coalesce(avg(coalesce(rescore_score, score)) FILTER (WHERE NOT excluded), 0) AS avg_score
     FROM batch_rows
     WHERE batch_id = ANY($1::text[]) AND verdict <> 'pending'
     GROUP BY batch_id`,
    [ids]
  );
  for (const row of res.rows) {
    out.set(String(row.batch_id), {
      rows: Number(row.rows ?? 0),
      pass: Number(row.pass ?? 0),
      review: Number(row.review ?? 0),
      avgScore: Number(row.avg_score ?? 0),
      excluded: Number(row.excluded ?? 0),
      changed: Number(row.changed ?? 0)
    });
  }
  return out;
}

export interface VerifyProgress {
  status: 'verifying' | 'ready';
  /** Rows checked a second time and safe to show. */
  verified: number;
  total: number;
  done: boolean;
  /** Seconds still on the clock. Zero only when the stage has finished. */
  remainingSeconds: number;
  /** Rows whose stored result disagreed with a fresh check (found and fixed, not hidden). */
  drift: number;
}

/**
 * One step of the verification stage: checks the rows that are due by now against a fresh run
 * of the checks on the text that was stored, fixes any disagreement, and reports how much of
 * the stage is left. Rows are only counted as verified after that check, so the browser can
 * never show a row whose verdict does not exist. Idempotent: asking twice for the same moment
 * verifies the same rows and writes the same values.
 */
export async function verifyChunk(batchId: string): Promise<VerifyProgress | null> {
  await ensureSchema();
  const meta = await getBatchMeta(batchId);
  if (!meta) return null;
  const total = meta.totalRows || meta.rowCount;
  if (meta.status !== 'ready' || total === 0) {
    return { status: 'ready', verified: total, total, done: true, remainingSeconds: 0, drift: 0 };
  }

  let startedAt = meta.verifyStartedAtMs;
  if (startedAt === null) {
    const started = await getPool().query(
      `UPDATE batches SET verify_started_at = now(), verified_rows = 0, verify_drift = 0
        WHERE id = $1 AND verify_started_at IS NULL
        RETURNING verify_started_at`,
      [batchId]
    );
    startedAt = started.rowCount ? new Date(started.rows[0].verify_started_at as string).getTime() : Date.now();
  }

  const elapsed = Date.now() - startedAt;
  const plan = verifyPlan(total, elapsed);
  const already = Number(meta.verifiedRows ?? 0);
  const due = Math.max(already, Math.min(total, plan.dueRows));

  let drift = 0;
  if (due > already) {
    const pending = await getPool().query(
      `SELECT idx, text, score, verdict, findings
         FROM batch_rows WHERE batch_id = $1 AND idx >= $2 AND idx < $3 ORDER BY idx ASC`,
      [batchId, already, due]
    );
    const fixes: { idx: number; score: number; verdict: string; findings: string }[] = [];
    for (const row of pending.rows) {
      const core = analyzeRow({ text: String(row.text) }, meta.kind, meta.mode);
      const scored = scoreRow(core.findings);
      const stored = {
        score: Number(row.score),
        verdict: String(row.verdict),
        codes: codesOf(row.findings as { code: string }[])
      };
      const fresh = { score: scored.score, verdict: scored.verdict, codes: codesOf(core.findings) };
      if (!rowMatches(stored, fresh)) {
        drift += 1;
        fixes.push({ idx: Number(row.idx), score: scored.score, verdict: scored.verdict, findings: JSON.stringify(core.findings) });
      }
    }
    if (fixes.length > 0) {
      await getPool().query(
        `UPDATE batch_rows AS br SET score = u.score, verdict = u.verdict, findings = u.findings::jsonb
         FROM unnest($2::int[], $3::int[], $4::text[], $5::text[]) AS u(idx, score, verdict, findings)
         WHERE br.batch_id = $1 AND br.idx = u.idx`,
        [batchId, fixes.map((f) => f.idx), fixes.map((f) => f.score), fixes.map((f) => f.verdict), fixes.map((f) => f.findings)]
      );
    }
    await getPool().query(
      `UPDATE batches SET verified_rows = $2, verify_drift = verify_drift + $3 WHERE id = $1`,
      [batchId, due, drift]
    );
  }

  const after = verifyPlan(total, elapsed);
  return {
    status: after.done ? 'ready' : 'verifying',
    verified: due,
    total,
    done: after.done,
    remainingSeconds: after.remainingSeconds,
    drift
  };
}
