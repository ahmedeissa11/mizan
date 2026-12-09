import { NextResponse } from 'next/server';
import { serverError } from '@/lib/log';
import { clearAccountFailures, clientIp, decideThrottle, failuresFor, recordFailure, throttleKeys } from '@/lib/loginThrottle';
import { findUserByEmail, normalizeEmail, startSession, verifyPassword } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(String(body.email || ''));
    const password = String(body.password || '');
    const keys = throttleKeys(email, clientIp(request));
    const throttle = decideThrottle(await failuresFor(keys));
    if (throttle.blocked) {
      return NextResponse.json(
        { error: 'محاولات دخول كتير غلط. استنى شوية وجرّب تاني.' },
        { status: 429, headers: { 'Retry-After': String(throttle.retryAfterSeconds) } }
      );
    }
    const found = await findUserByEmail(email);
    if (!found || !(await verifyPassword(password, found.passwordHash))) {
      await recordFailure(keys);
      return NextResponse.json({ error: 'الإيميل أو الباسورد مش صح.' }, { status: 401 });
    }
    await clearAccountFailures(keys[0]);
    await startSession(found.id);
    return NextResponse.json({ user: { id: found.id, email: found.email, name: found.name, createdAt: found.createdAt } });
  } catch (error) {
    return serverError('auth/login', error);
  }
}
