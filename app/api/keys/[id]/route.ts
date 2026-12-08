import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { revokeApiKey } from '@/lib/apikeys';

export const dynamic = 'force-dynamic';

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'لازم تسجل دخول.' }, { status: 401 });
  const { id } = await params;
  const ok = await revokeApiKey(user.id, id);
  if (!ok) return NextResponse.json({ error: 'المفتاح مش موجود.' }, { status: 404 });
  return NextResponse.json({ ok: true });
}
