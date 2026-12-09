import { NextResponse } from 'next/server';
import { guard, withRateHeaders } from '@/lib/apiv1';
import { getBatch, getBatchMeta } from '@/lib/repo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request);
  if (!g.ok) return g.response;
  const { id } = await params;

  const meta = await getBatchMeta(id);
  if (!meta || meta.ownerId !== g.key.userId) {
    return withRateHeaders(NextResponse.json({ error: 'not_found', message: 'مفيش دفعة بالـ id ده على حسابك.' }, { status: 404 }), g.rate);
  }

  // Read only. A batch that is still processing is advanced with POST /api/v1/batches/:id/process
  // (or by the resume job), never by a GET.
  const fresh = (await getBatchMeta(id))!;
  const payload: Record<string, unknown> = {
    id: fresh.id,
    name: fresh.sourceName,
    status: fresh.status,
    error: fresh.status === 'failed' ? fresh.error : undefined,
    total: fresh.totalRows,
    processed: fresh.processedRows,
    passRate: fresh.status === 'ready' ? fresh.passRate : null,
    // Three states: a review row is neither a pass nor a failure.
    counts: { pass: fresh.passCount, review: fresh.reviewCount, fail: fresh.failCount },
    mode: fresh.mode,
    createdAt: fresh.createdAt
  };

  if (fresh.status === 'ready') {
    payload.summary = fresh.summary;
    payload.urls = { report: `/batches/${fresh.id}`, export: `/api/v1/batches/${fresh.id}/export?format=csv` };
    const batch = await getBatch(id);
    payload.rows = (batch?.rows ?? []).slice(0, 200).map((row) => ({
      row: row.index + 1,
      score: row.score,
      verdict: row.verdict,
      reasons: row.findings.map((f) => f.code),
      dialect: row.metrics.dialect.lean,
      text: row.text
    }));
    payload.rowsTruncated = (batch?.rows.length ?? 0) > 200;
  }

  return withRateHeaders(NextResponse.json(payload), g.rate);
}
