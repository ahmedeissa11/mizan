import { NextResponse } from 'next/server';
import { endSession, findUserByEmail, getCurrentUser, verifyPassword } from '@/lib/auth';
import { deleteAccount } from '@/lib/deletion';

export const dynamic = 'force-dynamic';

/** Deletes the signed-in account and all its data. Needs the password (or the word DELETE for Google-only accounts). */
export async function DELETE(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: 'لازم تسجل دخول.' }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const full = await findUserByEmail(user.email);
  if (full?.passwordHash) {
    const ok = await verifyPassword(String(body.password || ''), full.passwordHash);
    if (!ok) return NextResponse.json({ error: 'الباسورد مش صح.' }, { status: 401 });
  } else if (body.confirm !== 'DELETE') {
    return NextResponse.json({ error: 'اكتب DELETE للتأكيد.' }, { status: 400 });
  }
  try {
    const result = await deleteAccount(user.id);
    await endSession().catch(() => undefined);
    return NextResponse.json({ ok: true, deletedBatches: result.batches });
  } catch {
    return NextResponse.json({ error: 'حصل خطأ أثناء حذف الحساب.' }, { status: 500 });
  }
}
