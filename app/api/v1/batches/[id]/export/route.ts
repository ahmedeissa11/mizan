import { NextResponse } from 'next/server';
import { guard, withRateHeaders } from '@/lib/apiv1';
import { getBatch, getBatchMeta } from '@/lib/repo';
import { toCsv } from '@/lib/csv';

export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await guard(request);
  if (!g.ok) return g.response;
  const { id } = await params;
  const meta = await getBatchMeta(id);
  if (!meta || meta.ownerId !== g.key.userId) {
    return withRateHeaders(NextResponse.json({ error: 'not_found', message: 'مفيش دفعة بالـ id ده على حسابك.' }, { status: 404 }), g.rate);
  }
  if (meta.status !== 'ready') {
    return withRateHeaders(NextResponse.json({ error: 'not_ready', message: 'الدفعة لسه بتتعالج، استنى لحد status=ready.' }, { status: 409 }), g.rate);
  }

  const format = new URL(request.url).searchParams.get('format') === 'json' ? 'json' : 'csv';
  const batch = await getBatch(id);
  if (!batch) {
    return withRateHeaders(NextResponse.json({ error: 'not_found' }, { status: 404 }), g.rate);
  }

  const rows = batch.rows.map((row) => ({
    row: row.index + 1,
    score: row.score,
    verdict: row.verdict,
    audio_file: row.audioFileName ?? '',
    reasons: row.findings.map((f) => f.code).join(' | '),
    reason_details: row.findings.map((f) => f.message).join(' | '),
    chars: row.metrics.chars,
    words: row.metrics.words,
    dialect_lean: row.metrics.dialect.lean,
    dialect_confidence: row.metrics.dialect.confidence,
    chars_per_second: row.metrics.audio?.charsPerSecond ?? '',
    silence_ratio: row.metrics.audio?.silenceRatio ?? '',
    text: row.text
  }));

  if (format === 'json') {
    return withRateHeaders(
      NextResponse.json({ batch: { id: batch.id, name: batch.sourceName, summary: batch.summary }, rows }),
      g.rate
    );
  }

  const csv = toCsv(rows, [
    'row', 'score', 'verdict', 'audio_file', 'reasons', 'reason_details',
    'chars', 'words', 'dialect_lean', 'dialect_confidence', 'chars_per_second', 'silence_ratio', 'text'
  ]);
  return withRateHeaders(
    new NextResponse(csv, {
      headers: {
        'content-type': 'text/csv; charset=utf-8',
        'content-disposition': `attachment; filename="mizan-${id}.csv"`
      }
    }),
    g.rate
  );
}
