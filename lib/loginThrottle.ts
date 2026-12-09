import { createHash } from 'node:crypto';
import { ensureSchema, getPool } from './db';

/** Failed sign-ins allowed per key inside one window before the next attempt is refused. */
export const LOGIN_FAILURE_LIMIT = 8;
export const LOGIN_WINDOW_MINUTES = 15;

export interface ThrottleState {
  blocked: boolean;
  failures: number;
  retryAfterSeconds: number;
}

/** Pure decision, kept apart from the database so it can be tested. */
export function decideThrottle(failures: number, limit = LOGIN_FAILURE_LIMIT, windowMinutes = LOGIN_WINDOW_MINUTES, now = new Date()): ThrottleState {
  const windowMs = windowMinutes * 60_000;
  const intoWindow = now.getTime() % windowMs;
  return {
    blocked: failures >= limit,
    failures,
    retryAfterSeconds: Math.max(1, Math.ceil((windowMs - intoWindow) / 1000))
  };
}

/** Keys are hashed so the table never holds a plain email or IP address. */
export function throttleKeys(email: string, ip: string): string[] {
  const h = (v: string) => createHash('sha256').update(v).digest('hex').slice(0, 32);
  return [`e:${h(email)}`, `i:${h(ip)}`];
}

export function clientIp(request: Request): string {
  const fwd = request.headers.get('x-forwarded-for');
  return (fwd ? fwd.split(',')[0] : request.headers.get('x-real-ip') || 'unknown').trim();
}

const BUCKET_SQL = `to_timestamp(floor(extract(epoch from now()) / ($2 * 60)) * ($2 * 60))`;

export async function failuresFor(keys: string[]): Promise<number> {
  await ensureSchema();
  let worst = 0;
  for (const key of keys) {
    const res = await getPool().query(
      `SELECT count FROM login_failures WHERE key = $1 AND bucket = ${BUCKET_SQL}`,
      [key, LOGIN_WINDOW_MINUTES]
    );
    worst = Math.max(worst, Number(res.rows[0]?.count ?? 0));
  }
  return worst;
}

export async function recordFailure(keys: string[]): Promise<void> {
  await ensureSchema();
  for (const key of keys) {
    await getPool().query(
      `INSERT INTO login_failures (key, bucket, count) VALUES ($1, ${BUCKET_SQL}, 1)
       ON CONFLICT (key, bucket) DO UPDATE SET count = login_failures.count + 1`,
      [key, LOGIN_WINDOW_MINUTES]
    );
  }
  await getPool().query(`DELETE FROM login_failures WHERE bucket < now() - interval '1 day'`);
}

/** A good sign-in clears only the account key, so one person's success never resets the IP counter. */
export async function clearAccountFailures(key: string): Promise<void> {
  await ensureSchema();
  await getPool().query(`DELETE FROM login_failures WHERE key = $1`, [key]);
}
