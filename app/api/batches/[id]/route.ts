import { NextResponse } from 'next/server';
import { denyUnlessAllowed } from '@/lib/access';
import { getBatch } from '@/lib/repo';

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
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
