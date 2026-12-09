import { NextResponse } from 'next/server';
import { guard, withRateHeaders } from '@/lib/apiv1';
import { createTextJob, getBatchMeta, listBatchesByOwner, runChunk } from '@/lib/repo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_ROWS = 20000;
const MAX_ROW_CHARS = 5000;

export async function GET(request: Request) {
  const g = await guard(request);
  if (!g.ok) return g.response;
  const batches = await listBatchesByOwner(g.key.userId, 50);
  return withRateHeaders(
    NextResponse.json({
      batches: batches.map((b) => ({
        id: b.id,
        name: b.sourceName,
        kind: b.kind,
        status: b.status,
        total: b.totalRows,
        processed: b.processedRows,
        rows: b.rowCount,
        passRate: b.status === 'ready' ? b.passRate : null,
        counts: { pass: b.passCount, review: b.reviewCount, fail: b.failCount },
        mode: b.mode,
        createdAt: b.createdAt
      }))
    }),
    g.rate
  );
}

export async function POST(request: Request) {
  const g = await guard(request);
  if (!g.ok) return g.response;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return withRateHeaders(NextResponse.json({ error: 'invalid_body', message: 'لازم JSON فيه rows أو texts.' }, { status: 400 }), g.rate);
  }

  const rawRows = Array.isArray(body.rows) ? body.rows : Array.isArray(body.texts) ? body.texts : null;
  if (!rawRows) {
    return withRateHeaders(
      NextResponse.json({ error: 'invalid_body', message: 'rows لازم تكون مصفوفة نصوص أو كائنات فيها text.' }, { status: 400 }),
      g.rate
    );
  }

  const texts = rawRows
    .map((row: unknown) => {
      if (typeof row === 'string') return row;
      if (row && typeof row === 'object' && typeof (row as { text?: unknown }).text === 'string') {
        return (row as { text: string }).text;
      }
      return '';
    })
    .map((text: string) => text.trim().slice(0, MAX_ROW_CHARS));

  // Empty rows are kept on purpose: they are scored and fail (shape.empty), which is what the caller needs to see.
  if (!texts.some((text: string) => text.length > 0)) {
    return withRateHeaders(NextResponse.json({ error: 'invalid_body', message: 'مفيش أي سطر نص فيه محتوى.' }, { status: 400 }), g.rate);
  }
  if (texts.length > MAX_ROWS) {
    return withRateHeaders(
      NextResponse.json({ error: 'too_many_rows', message: `الحد الأقصى ${MAX_ROWS} سطر في الدفعة.`, maxRows: MAX_ROWS }, { status: 413 }),
      g.rate
    );
  }

  const name = typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 120) : 'api-batch';
  const id = await createTextJob(texts, name, g.key.userId);
  await runChunk(id);
  const meta = await getBatchMeta(id);

  return withRateHeaders(
    NextResponse.json(
      {
        id,
        status: meta?.status ?? 'processing',
        total: meta?.totalRows ?? texts.length,
        processed: meta?.processedRows ?? 0,
        passRate: meta?.status === 'ready' ? meta?.passRate ?? null : null,
        urls: {
          self: `/api/v1/batches/${id}`,
          report: `/batches/${id}`,
          export: `/api/v1/batches/${id}/export?format=csv`
        }
      },
      { status: 202 }
    ),
    g.rate
  );
}
