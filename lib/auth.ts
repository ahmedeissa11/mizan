import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { cookies } from 'next/headers';
import { getPool, ensureSchema } from './db';

const scrypt = promisify(scryptCb) as (password: string, salt: string, keylen: number) => Promise<Buffer>;

export const SESSION_COOKIE = 'mz_session';
const SESSION_DAYS = 30;

export interface AuthUser {
  id: string;
  email: string;
  name: string | null;
  createdAt: string;
  emailVerifiedAt: string | null;
}

export function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

export function newToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, 64);
  return `scrypt$${salt}$${key.toString('hex')}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !salt || !hash) return false;
  const key = await scrypt(password, salt, 64);
  const expected = Buffer.from(hash, 'hex');
  return key.length === expected.length && timingSafeEqual(key, expected);
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function validEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(email);
}

export async function createUser(email: string, password: string, name: string | null): Promise<AuthUser> {
  await ensureSchema();
  const id = `u_${newToken(12)}`;
  const hash = await hashPassword(password);
  const res = await getPool().query(
    `INSERT INTO users (id, email, name, password_hash) VALUES ($1,$2,$3,$4)
     RETURNING id, email, name, created_at`,
    [id, normalizeEmail(email), name, hash]
  );
  const row = res.rows[0];
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: new Date(row.created_at).toISOString(),
    emailVerifiedAt: null
  };
}

export async function findUserByEmail(email: string): Promise<(AuthUser & { passwordHash: string }) | null> {
  await ensureSchema();
  const res = await getPool().query(
    'SELECT id, email, name, created_at, password_hash, email_verified_at FROM users WHERE email = $1',
    [normalizeEmail(email)]
  );
  if (!res.rowCount) return null;
  const row = res.rows[0];
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: new Date(row.created_at).toISOString(),
    emailVerifiedAt: row.email_verified_at ? new Date(row.email_verified_at).toISOString() : null,
    passwordHash: row.password_hash
  };
}

/** Creates a session row and sets the cookie. Returns the raw token. */
export async function startSession(userId: string): Promise<string> {
  await ensureSchema();
  const token = newToken(32);
  const expires = new Date(Date.now() + SESSION_DAYS * 24 * 60 * 60 * 1000);
  await getPool().query(
    'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES ($1,$2,$3)',
    [sha256(token), userId, expires]
  );
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    expires
  });
  return token;
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await ensureSchema();
    await getPool().query('DELETE FROM sessions WHERE token_hash = $1', [sha256(token)]);
  }
  store.delete(SESSION_COOKIE);
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    await ensureSchema();
    const res = await getPool().query(
      `SELECT u.id, u.email, u.name, u.created_at, u.email_verified_at
       FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > now()`,
      [sha256(token)]
    );
    if (!res.rowCount) return null;
    const row = res.rows[0];
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      createdAt: new Date(row.created_at).toISOString(),
      emailVerifiedAt: row.email_verified_at ? new Date(row.email_verified_at).toISOString() : null
    };
  } catch {
    return null;
  }
}

export async function changePassword(userId: string, currentPassword: string, nextPassword: string): Promise<boolean> {
  await ensureSchema();
  const res = await getPool().query('SELECT password_hash FROM users WHERE id = $1', [userId]);
  if (!res.rowCount) return false;
  const ok = await verifyPassword(currentPassword, res.rows[0].password_hash);
  if (!ok) return false;
  const hash = await hashPassword(nextPassword);
  await getPool().query('UPDATE users SET password_hash = $2 WHERE id = $1', [userId, hash]);
  // Every other session is dropped; the current one stays valid.
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) {
    await getPool().query('DELETE FROM sessions WHERE user_id = $1 AND token_hash <> $2', [userId, sha256(token)]);
  }
  return true;
}

export interface GoogleProfile {
  sub: string;
  email: string;
  name: string | null;
}

/** Finds the user for a Google account, creating one when the email is new. */
export async function upsertGoogleUser(profile: GoogleProfile): Promise<AuthUser> {
  await ensureSchema();
  const email = normalizeEmail(profile.email);
  const existing = await getPool().query(
    'SELECT id, email, name, created_at, google_sub FROM users WHERE google_sub = $1 OR email = $2 LIMIT 1',
    [profile.sub, email]
  );
  if (existing.rowCount) {
    const row = existing.rows[0];
    await getPool().query(
      'UPDATE users SET google_sub = COALESCE(google_sub, $2), email_verified_at = COALESCE(email_verified_at, now()) WHERE id = $1',
      [row.id, profile.sub]
    );
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      createdAt: new Date(row.created_at).toISOString(),
      emailVerifiedAt: null
    };
  }
  const id = `u_${newToken(12)}`;
  const res = await getPool().query(
    `INSERT INTO users (id, email, name, password_hash, google_sub, email_verified_at)
     VALUES ($1,$2,$3,NULL,$4, now())
     RETURNING id, email, name, created_at`,
    [id, email, profile.name, profile.sub]
  );
  const row = res.rows[0];
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    createdAt: new Date(row.created_at).toISOString(),
    emailVerifiedAt: row.created_at ? new Date(row.created_at).toISOString() : null
  };
}
