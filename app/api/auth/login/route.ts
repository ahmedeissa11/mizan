import { NextResponse } from 'next/server';
import { findUserByEmail, normalizeEmail, startSession, verifyPassword } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(String(body.email || ''));
    const password = String(body.password || '');
    const found = await findUserByEmail(email);
    if (!found || !(await verifyPassword(password, found.passwordHash))) {
      return NextResponse.json({ error: 'الإيميل أو الباسورد مش صح.' }, { status: 401 });
    }
    await startSession(found.id);
    return NextResponse.json({ user: { id: found.id, email: found.email, name: found.name, createdAt: found.createdAt } });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
