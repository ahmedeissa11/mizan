import { NextResponse } from 'next/server';
import { denyUnlessAllowed } from '@/lib/access';
import { verifyChunk } from '@/lib/repo';
import { serverError } from '@/lib/log';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * One step of the verification stage the processing page runs after the analysis.
 * The API path (`/api/batches/:id/process`) does not call this: the pacing belongs to the
 * screen the user watches, not to the machine-readable path.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const denied = await denyUnlessAllowed(id, 'write');
    if (denied) return denied;
    const progress = await verifyChunk(id);
    if (!progress) return NextResponse.json({ error: 'الدفعة مش موجودة.' }, { status: 404 });
    return NextResponse.json(progress);
  } catch (error) {
    return serverError('batch-verify', error);
  }
}
