import { NextResponse } from 'next/server';
import { changePassword, getCurrentUser } from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'لازم تسجل دخول.' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const current = String(body.current || '');
  const next = String(body.next || '');
  if (next.length < 8) return NextResponse.json({ error: 'الباسورد الجديد لازم 8 حروف على الأقل.' }, { status: 400 });
  const ok = await changePassword(user.id, current, next);
  if (!ok) return NextResponse.json({ error: 'الباسورد الحالي مش صح.' }, { status: 401 });
  return NextResponse.json({ ok: true });
}
