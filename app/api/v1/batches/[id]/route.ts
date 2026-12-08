import { NextResponse } from 'next/server';
import { guard, withRateHeaders } from '@/lib/apiv1';
import { getBatch, getBatchMeta, runChunk } from '@/lib/repo';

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

  // While a batch is processing, each GET advances one chunk so a client can poll until it is ready.
  if (meta.status === 'processing') {
    await runChunk(id);
  }

  const fresh = (await getBatchMeta(id))!;
  const payload: Record<string, unknown> = {
    id: fresh.id,
    name: fresh.sourceName,
    status: fresh.status,
    total: fresh.totalRows,
    processed: fresh.processedRows,
    passRate: fresh.status === 'ready' ? fresh.passRate : null,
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
