import { NextResponse } from 'next/server';
import { guard, withRateHeaders } from '@/lib/apiv1';
import { getBatchMeta, runChunk } from '@/lib/repo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Advances a processing batch by one chunk. Call it until status is "ready". Safe to repeat. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request);
  if (!g.ok) return g.response;
  const { id } = await params;
  const meta = await getBatchMeta(id);
  if (!meta || meta.ownerId !== g.key.userId) {
    return withRateHeaders(NextResponse.json({ error: 'not_found', message: 'مفيش دفعة بالـ id ده على حسابك.' }, { status: 404 }), g.rate);
  }
  try {
    const result = await runChunk(id);
    return withRateHeaders(
      NextResponse.json({ id, status: result.status, total: result.total, processed: result.processed, passRate: result.status === 'ready' ? result.passRate : null }),
      g.rate
    );
  } catch {
    return withRateHeaders(NextResponse.json({ error: 'processing_failed', message: 'حصل خطأ أثناء المعالجة، جرّب تاني.' }, { status: 500 }), g.rate);
  }
}
