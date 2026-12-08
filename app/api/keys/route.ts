import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { createApiKey, listApiKeys } from '@/lib/apikeys';

export const dynamic = 'force-dynamic';

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'لازم تسجل دخول.' }, { status: 401 });
  return NextResponse.json({ keys: await listApiKeys(user.id) });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'لازم تسجل دخول.' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const existing = await listApiKeys(user.id);
  if (existing.filter((k) => !k.revokedAt).length >= 5) {
    return NextResponse.json({ error: 'الحد الأقصى 5 مفاتيح شغالة لكل حساب.' }, { status: 400 });
  }
  const created = await createApiKey(user.id, String(body.name || 'مفتاح'));
  return NextResponse.json({ key: created }, { status: 201 });
}
