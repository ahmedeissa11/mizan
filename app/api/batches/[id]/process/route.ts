import { NextResponse } from 'next/server';
import { serverError } from '@/lib/log';
import { denyUnlessAllowed } from '@/lib/access';
import { getBatchMeta, runChunks } from '@/lib/repo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const denied = await denyUnlessAllowed(id, 'write');
  if (denied) return denied;
  try {
    const meta = await getBatchMeta(id);
    if (!meta) return NextResponse.json({ error: 'الدفعة مش موجودة.' }, { status: 404 });
    const result = await runChunks(id);
    return NextResponse.json(result);
  } catch (error) {
    return serverError('batches/[id]/process', error);
  }
}
