import { NextResponse } from 'next/server';
import { serverError } from '@/lib/log';
import { denyUnlessAllowed } from '@/lib/access';
import { getBatch } from '@/lib/repo';
import { deleteBatch } from '@/lib/deletion';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const denied = await denyUnlessAllowed(id, 'read').catch(() => null);
  if (denied) return denied;
  try {
    const batch = await getBatch(id);
    if (!batch) return NextResponse.json({ error: 'الدفعة مش موجودة.' }, { status: 404 });
    return NextResponse.json(batch);
  } catch (error) {
    return serverError('batches/[id]', error);
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const denied = await denyUnlessAllowed(id, 'write').catch(() => null);
  if (denied) return denied;
  try {
    const ok = await deleteBatch(id);
    if (!ok) return NextResponse.json({ error: 'الدفعة مش موجودة.' }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: 'حصل خطأ أثناء الحذف.' }, { status: 500 });
  }
}
