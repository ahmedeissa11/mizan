import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getBatch, getBatchMeta } from '@/lib/repo';
import { getPool } from '@/lib/db';
import { recomputeStats } from '@/lib/recompute';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * Rebuilds the batch statistics from the current rows after a review edit.
 * The write is guarded by the stats version: if another edit landed while this
 * recompute was running, nothing is written and the caller is told to retry,
 * so two snapshots are never added together.
 */
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const batch = await getBatchMeta(id).catch(() => null);
  if (!batch) return NextResponse.json({ error: 'الدفعة مش موجودة.' }, { status: 404 });

  if (batch.ownerId) {
    const user = await getCurrentUser().catch(() => null);
    if (!user || user.id !== batch.ownerId) {
      return NextResponse.json({ error: 'الدفعة دي مش على حسابك.' }, { status: 403 });
    }
  }

  const full = await getBatch(id).catch(() => null);
  if (!full) return NextResponse.json({ error: 'الدفعة مش موجودة.' }, { status: 404 });

  const version = full.statsVersion;
  const stats = recomputeStats(full.rows, full.kind);

  const result = await getPool().query(
    `UPDATE batches
        SET summary = $2::jsonb, pass_count = $3, fail_count = $4, pass_rate = $5, row_count = $6,
            stats_state = 'ready', stats_updated_at = now()
      WHERE id = $1 AND stats_version = $7
      RETURNING stats_version`,
    [id, JSON.stringify(stats.summary), stats.summary.pass, stats.summary.fail, stats.summary.passRate, stats.rows, version]
  );

  if (!result.rowCount) {
    return NextResponse.json({ ok: false, stale: true, note: 'في تعديل تاني حصل أثناء الحساب، فالنتيجة دي اتجاهلت.' });
  }

  return NextResponse.json({
    ok: true,
    version: result.rows[0].stats_version,
    summary: stats.summary,
    rows: stats.rows,
    excluded: stats.excluded,
    changed: stats.changed
  });
}
