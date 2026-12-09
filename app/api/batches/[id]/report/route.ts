import { NextResponse } from 'next/server';
import { denyUnlessAllowed } from '@/lib/access';
import { getBatch, refreshBatchStats } from '@/lib/repo';
import { effectiveRow } from '@/lib/aggregate';
import { buildBatchReport } from '@/lib/pdf/report';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const denied = await denyUnlessAllowed(id, 'read');
  if (denied) return denied;
  // The report must describe the batch as it stands, so stale statistics are rebuilt first.
  await refreshBatchStats(id).catch(() => false);
  const batch = await getBatch(id).catch(() => null);
  if (!batch) return NextResponse.json({ error: 'الدفعة مش موجودة.' }, { status: 404 });
  if (batch.status !== 'ready' || !batch.summary) {
    return NextResponse.json({ error: 'الدفعة لسه بتتفحص، التقرير هيتولّد بعد ما تخلص.' }, { status: 409 });
  }

  // The report describes the batch as it stands now: excluded rows are gone and
  // a re-checked row carries its new verdict.
  const failures = batch.rows
    .filter((row) => !row.excluded)
    .filter((row) => effectiveRow(row).verdict === 'fail');
  const pdf = await buildBatchReport({
    id: batch.id,
    createdAt: batch.createdAt,
    kind: batch.kind,
    sourceName: batch.sourceName,
    summary: batch.summary,
    failures,
    failTotal: failures.length
  });

  return new NextResponse(pdf as unknown as BodyInit, {
    headers: {
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="mizan-${batch.id.slice(0, 12)}.pdf"`,
      'cache-control': 'no-store'
    }
  });
}
