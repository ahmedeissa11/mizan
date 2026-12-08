import { getPool, ensureSchema } from './db';
import { newToken, sha256 } from './auth';

export const KEY_PREFIX = 'mz_live_';
export const RATE_LIMIT_PER_MINUTE = 60;

export interface ApiKeyRecord {
  id: string;
  name: string;
  prefix: string;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

export interface CreatedApiKey extends ApiKeyRecord {
  /** Shown once, at creation. Only the hash is stored. */
  key: string;
}

export async function createApiKey(userId: string, name: string): Promise<CreatedApiKey> {
  await ensureSchema();
  const key = `${KEY_PREFIX}${newToken(24)}`;
  const id = `k_${newToken(9)}`;
  const prefix = key.slice(0, KEY_PREFIX.length + 6);
  const cleanName = (name || 'مفتاح').trim().slice(0, 60) || 'مفتاح';
  const res = await getPool().query(
    `INSERT INTO api_keys (id, user_id, name, prefix, key_hash) VALUES ($1,$2,$3,$4,$5)
     RETURNING id, name, prefix, created_at`,
    [id, userId, cleanName, prefix, sha256(key)]
  );
  const row = res.rows[0];
  return {
    id: row.id,
    name: row.name,
    prefix: row.prefix,
    createdAt: new Date(row.created_at).toISOString(),
    lastUsedAt: null,
    revokedAt: null,
    key
  };
}

export async function listApiKeys(userId: string): Promise<ApiKeyRecord[]> {
  await ensureSchema();
  const res = await getPool().query(
    `SELECT id, name, prefix, created_at, last_used_at, revoked_at FROM api_keys
     WHERE user_id = $1 ORDER BY created_at DESC`,
    [userId]
  );
  return res.rows.map((r) => ({
    id: r.id,
    name: r.name,
    prefix: r.prefix,
    createdAt: new Date(r.created_at).toISOString(),
    lastUsedAt: r.last_used_at ? new Date(r.last_used_at).toISOString() : null,
    revokedAt: r.revoked_at ? new Date(r.revoked_at).toISOString() : null
  }));
}

export async function revokeApiKey(userId: string, id: string): Promise<boolean> {
  await ensureSchema();
  const res = await getPool().query(
    `UPDATE api_keys SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
    [id, userId]
  );
  return Boolean(res.rowCount);
}

export interface AuthKey {
  keyId: string;
  userId: string;
}

/** Reads `Authorization: Bearer mz_live_...` and resolves it to a live key. */
export async function authenticateRequest(request: Request): Promise<AuthKey | null> {
  const header = request.headers.get('authorization') || '';
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return null;
  const raw = match[1].trim();
  if (!raw.startsWith(KEY_PREFIX)) return null;
  await ensureSchema();
  const res = await getPool().query(
    'SELECT id, user_id FROM api_keys WHERE key_hash = $1 AND revoked_at IS NULL',
    [sha256(raw)]
  );
  if (!res.rowCount) return null;
  const row = res.rows[0];
  await getPool().query('UPDATE api_keys SET last_used_at = now() WHERE id = $1', [row.id]);
  return { keyId: row.id, userId: row.user_id };
}

export interface RateLimitState {
  allowed: boolean;
  used: number;
  limit: number;
  retryAfterSeconds: number;
}

/** Fixed window per key per minute, counted in Postgres so it works without another service. */
export async function consumeRateLimit(keyId: string, limit = RATE_LIMIT_PER_MINUTE): Promise<RateLimitState> {
  await ensureSchema();
  const res = await getPool().query(
    `INSERT INTO api_usage (key_id, minute, count)
     VALUES ($1, date_trunc('minute', now()), 1)
     ON CONFLICT (key_id, minute) DO UPDATE SET count = api_usage.count + 1
     RETURNING count`,
    [keyId]
  );
  const used = Number(res.rows[0]?.count ?? 1);
  return {
    allowed: used <= limit,
    used,
    limit,
    retryAfterSeconds: Math.max(1, 60 - new Date().getSeconds())
  };
}
