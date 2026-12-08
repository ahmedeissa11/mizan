import { randomBytes } from 'node:crypto';
import { getPool, ensureSchema } from './db';
import { sha256 } from './auth';

export type EmailTokenPurpose = 'verify' | 'reset';

export const TOKEN_TTL_MINUTES: Record<EmailTokenPurpose, number> = {
  verify: 24 * 60,
  reset: 60
};

export interface EmailTokenRow {
  userId: string;
  purpose: string;
  expiresAt: Date;
  usedAt: Date | null;
}

export type TokenProblem = 'unknown' | 'used' | 'expired' | 'wrong-purpose';

export type TokenCheck = { ok: true } | { ok: false; problem: TokenProblem };

export function newRawToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(raw: string): string {
  return sha256(raw);
}

export function expiryFor(purpose: EmailTokenPurpose, now: Date = new Date()): Date {
  return new Date(now.getTime() + TOKEN_TTL_MINUTES[purpose] * 60 * 1000);
}

/** Pure rule set: a token is usable only for its own purpose, once, before it expires. */
export function checkToken(
  row: EmailTokenRow | null,
  purpose: EmailTokenPurpose,
  now: Date = new Date()
): TokenCheck {
  if (!row) return { ok: false, problem: 'unknown' };
  if (row.usedAt) return { ok: false, problem: 'used' };
  if (row.expiresAt.getTime() <= now.getTime()) return { ok: false, problem: 'expired' };
  if (row.purpose !== purpose) return { ok: false, problem: 'wrong-purpose' };
  return { ok: true };
}

/** Issues a fresh token, invalidating any unused token of the same purpose for this user. */
export async function issueEmailToken(userId: string, purpose: EmailTokenPurpose): Promise<string> {
  await ensureSchema();
  const raw = newRawToken();
  const pool = getPool();
  await pool.query('UPDATE email_tokens SET used_at = now() WHERE user_id = $1 AND purpose = $2 AND used_at IS NULL', [
    userId,
    purpose
  ]);
  await pool.query('INSERT INTO email_tokens (token_hash, user_id, purpose, expires_at) VALUES ($1,$2,$3,$4)', [
    hashToken(raw),
    userId,
    purpose,
    expiryFor(purpose)
  ]);
  return raw;
}

/** Burns the token and returns its user. Single use is enforced by the UPDATE predicate. */
export async function consumeEmailToken(
  raw: string,
  purpose: EmailTokenPurpose
): Promise<{ ok: true; userId: string } | { ok: false; problem: TokenProblem }> {
  if (!raw) return { ok: false, problem: 'unknown' };
  await ensureSchema();
  const pool = getPool();
  const hash = hashToken(raw);
  const burned = await pool.query(
    `UPDATE email_tokens SET used_at = now()
     WHERE token_hash = $1 AND purpose = $2 AND used_at IS NULL AND expires_at > now()
     RETURNING user_id`,
    [hash, purpose]
  );
  if (burned.rowCount) return { ok: true, userId: burned.rows[0].user_id };

  const existing = await pool.query(
    'SELECT user_id, purpose, expires_at, used_at FROM email_tokens WHERE token_hash = $1',
    [hash]
  );
  if (!existing.rowCount) return { ok: false, problem: 'unknown' };
  const row = existing.rows[0];
  const verdict = checkToken(
    {
      userId: row.user_id,
      purpose: row.purpose,
      expiresAt: new Date(row.expires_at),
      usedAt: row.used_at ? new Date(row.used_at) : null
    },
    purpose
  );
  return verdict.ok ? { ok: false, problem: 'unknown' } : { ok: false, problem: verdict.problem };
}

export async function markEmailVerified(userId: string): Promise<void> {
  await ensureSchema();
  await getPool().query('UPDATE users SET email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1', [userId]);
}

export async function isEmailVerified(userId: string): Promise<boolean> {
  await ensureSchema();
  const res = await getPool().query('SELECT email_verified_at FROM users WHERE id = $1', [userId]);
  return Boolean(res.rows[0]?.email_verified_at);
}

export async function setPasswordForUser(userId: string, passwordHash: string): Promise<void> {
  await ensureSchema();
  const pool = getPool();
  await pool.query('UPDATE users SET password_hash = $2, email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1', [
    userId,
    passwordHash
  ]);
  await pool.query('DELETE FROM sessions WHERE user_id = $1', [userId]);
}
