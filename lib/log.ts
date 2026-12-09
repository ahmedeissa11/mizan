import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';

/** One JSON line per error, so Vercel's runtime logs can be searched by scope or reference. Never logs request bodies. */
export function logError(scope: string, error: unknown, ref?: string): void {
  const err = error as { name?: string; message?: string; code?: string; stack?: string };
  console.error(
    JSON.stringify({
      level: 'error',
      scope,
      ref,
      name: err?.name,
      code: err?.code,
      message: String(err?.message ?? error).slice(0, 500),
      stack: err?.stack?.split('\n').slice(0, 4).join(' | ')
    })
  );
}

const ARABIC = /[\u0600-\u06FF]/;

/**
 * A safe 500 for the client. Our own errors carry Arabic text written for users and pass through;
 * anything else (database, library, network) is replaced by a generic message and a reference id
 * that matches the server log line.
 */
export function serverError(scope: string, error: unknown, status = 500): NextResponse {
  const ref = randomBytes(4).toString('hex');
  logError(scope, error, ref);
  const message = String((error as Error)?.message ?? '');
  const own = ARABIC.test(message) && message.length < 200;
  return NextResponse.json(
    { error: own ? message : 'حصل خطأ في السيرفر. جرّب تاني، ولو استمر ابعت الرقم المرجعي.', ref },
    { status }
  );
}
