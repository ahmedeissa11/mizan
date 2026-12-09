import { beforeEach, describe, expect, it, vi } from 'vitest';

const queries: { sql: string; params?: unknown[] }[] = [];
const query = vi.fn(async (sql: string, params?: unknown[]) => {
  queries.push({ sql, params });
  return { rowCount: 2, rows: [] };
});
vi.mock('../lib/db', () => ({
  ensureSchema: async () => undefined,
  getPool: () => ({ query, connect: async () => ({ query, release: () => undefined }) })
}));

import { deleteAccount, deleteBatch, purgeAnonymousBatches } from '../lib/deletion';

beforeEach(() => {
  queries.length = 0;
  query.mockClear();
});

describe('deletion', () => {
  it('never deletes the demo batch', async () => {
    expect(await deleteBatch('demo')).toBe(false);
    expect(queries).toHaveLength(0);
  });
  it('deleting a batch excludes demo rows in SQL', async () => {
    await deleteBatch('abc');
    expect(queries[0].sql).toMatch(/is_demo = false/);
    expect(queries[0].params).toEqual(['abc']);
  });
  it('retention only touches anonymous, non-demo, old batches', async () => {
    const n = await purgeAnonymousBatches(30);
    expect(n).toBe(2);
    const sql = queries[0].sql;
    expect(sql).toMatch(/owner_id IS NULL/);
    expect(sql).toMatch(/is_demo = false/);
    expect(queries[0].params).toEqual([30, 'demo']);
  });
  it('account deletion runs in a transaction and removes batches then the user', async () => {
    await deleteAccount('u1');
    const sqls = queries.map((q) => q.sql.trim().split(/\s+/).slice(0, 3).join(' '));
    expect(sqls[0]).toBe('BEGIN');
    expect(sqls.at(-1)).toBe('COMMIT');
    expect(queries.some((q) => /DELETE FROM batches WHERE owner_id = \$1/.test(q.sql))).toBe(true);
    expect(queries.some((q) => /DELETE FROM users/.test(q.sql))).toBe(true);
  });
});
