import { ensureSchema, getPool } from './db';
import { runChunk } from './repo';

/** A processing batch with no progress for this long is picked up by the resume job. */
export const RESUME_AFTER_MINUTES = 2;
/** A processing batch with no progress for this long is marked failed. */
export const FAIL_AFTER_HOURS = 6;

export type StaleAction = 'wait' | 'resume' | 'fail';

export function decideStale(lastProgressAt: Date, now = new Date()): StaleAction {
  const idleMs = now.getTime() - lastProgressAt.getTime();
  if (idleMs >= FAIL_AFTER_HOURS * 60 * 60 * 1000) return 'fail';
  if (idleMs >= RESUME_AFTER_MINUTES * 60 * 1000) return 'resume';
  return 'wait';
}

/**
 * Finishes batches whose browser went away, and marks hopeless ones failed.
 * Stays inside a time budget so the cron request itself never times out.
 */
export async function resumeStalledBatches(budgetMs = 45_000): Promise<{ resumed: number; failed: number }> {
  await ensureSchema();
  const pool = getPool();
  const failed = await pool.query(
    `UPDATE batches
        SET status = 'failed', error = 'المعالجة وقفت ومكملتش. ارفع الملف تاني.'
      WHERE status = 'processing' AND last_progress_at < now() - ($1::int * interval '1 hour')
      RETURNING id`,
    [FAIL_AFTER_HOURS]
  );
  const stalled = await pool.query(
    `SELECT id FROM batches
      WHERE status = 'processing' AND last_progress_at < now() - ($1::int * interval '1 minute')
      ORDER BY last_progress_at ASC LIMIT 20`,
    [RESUME_AFTER_MINUTES]
  );
  const started = Date.now();
  let resumed = 0;
  for (const row of stalled.rows) {
    while (Date.now() - started < budgetMs) {
      const result = await runChunk(row.id as string).catch(() => null);
      if (!result || result.status !== 'processing') {
        if (result) resumed += 1;
        break;
      }
    }
    if (Date.now() - started >= budgetMs) break;
  }
  return { resumed, failed: failed.rowCount ?? 0 };
}
