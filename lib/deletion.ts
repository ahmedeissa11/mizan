import { ensureSchema, getPool } from './db';
import { DEMO_BATCH_ID } from './repo';

/** Days an anonymous (no account) batch is kept before the retention job removes it. */
export const ANON_RETENTION_DAYS = 30;

/** Removes a batch and, through the foreign key, every row and text stored for it. */
export async function deleteBatch(id: string): Promise<boolean> {
  if (id === DEMO_BATCH_ID) return false;
  await ensureSchema();
  const res = await getPool().query('DELETE FROM batches WHERE id = $1 AND is_demo = false RETURNING id', [id]);
  return Boolean(res.rowCount);
}

/** Removes the account and everything tied to it: batches and rows, sessions, API keys, email tokens, usage. */
export async function deleteAccount(userId: string): Promise<{ batches: number }> {
  await ensureSchema();
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const batches = await client.query('DELETE FROM batches WHERE owner_id = $1 AND is_demo = false RETURNING id', [userId]);
    await client.query('DELETE FROM api_usage WHERE key_id IN (SELECT id FROM api_keys WHERE user_id = $1)', [userId]).catch(() => undefined);
    await client.query('DELETE FROM users WHERE id = $1', [userId]);
    await client.query('COMMIT');
    return { batches: batches.rowCount ?? 0 };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Deletes anonymous batches older than the retention window. Never touches owned batches or the demo. */
export async function purgeAnonymousBatches(days = ANON_RETENTION_DAYS): Promise<number> {
  await ensureSchema();
  const res = await getPool().query(
    `DELETE FROM batches
      WHERE owner_id IS NULL AND is_demo = false AND id <> $2
        AND created_at < now() - ($1::int * interval '1 day')
      RETURNING id`,
    [days, DEMO_BATCH_ID]
  );
  return res.rowCount ?? 0;
}
