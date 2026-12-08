import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getBatchMeta } from '@/lib/repo';
import { getPool } from '@/lib/db';
import { analyzeRow, buildRowResults } from '@/lib/checks';
import { buildReviewPatch } from '@/lib/reviewPatch';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const MAX_LENGTH = 8000;

/**
 * Review actions on one row, all of which preserve the original:
 * - a corrected text is stored beside the original and the row checks re-run on it,
 *   so the reviewer sees the new verdict instead of the old one;
 * - a junk row can be excluded, which keeps it visible but drops it from the
 *   numbers and the export.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const batch = await getBatchMeta(id).catch(() => null);
  if (!batch) return NextResponse.json({ error: 'الدفعة مش موجودة.' }, { status: 404 });

  if (batch.ownerId) {
    const user = await getCurrentUser().catch(() => null);
    if (!user || user.id !== batch.ownerId) {
      return NextResponse.json({ error: 'الدفعة دي مش على حسابك.' }, { status: 403 });
    }
  }

  let body: { idx?: unknown; correctedText?: unknown; excluded?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'الطلب مش مفهوم.' }, { status: 400 });
  }

  const idx = Number(body.idx);
  if (!Number.isInteger(idx) || idx < 0) {
    return NextResponse.json({ error: 'رقم السطر غلط.' }, { status: 400 });
  }

  const pool = getPool();
  const current = await pool.query('SELECT text FROM batch_rows WHERE batch_id = $1 AND idx = $2', [id, idx]);
  if (!current.rowCount) return NextResponse.json({ error: 'السطر مش موجود في الدفعة دي.' }, { status: 404 });

  let rescore: { score: number; verdict: string; findings: unknown } | null = null;
  let clearedRescore = false;

  if (typeof body.correctedText === 'string') {
    const corrected = body.correctedText.trim().slice(0, MAX_LENGTH);
    if (corrected) {
      // Re-run the row checks on the corrected text so the row shows its new state.
      const scored = buildRowResults([analyzeRow({ text: corrected }, 'text')])[0];
      rescore = { score: scored.score, verdict: scored.verdict, findings: scored.findings };
    } else {
      clearedRescore = true;
    }
    body.correctedText = corrected;
  }

  const plan = buildReviewPatch(
    {
      correctedText: typeof body.correctedText === 'string' ? body.correctedText : undefined,
      excluded: typeof body.excluded === 'boolean' ? body.excluded : undefined
    },
    2,
    rescore
  );
  const patch = plan.columns;
  const values: unknown[] = [id, idx, ...plan.values];

  const result = await pool.query(
    `UPDATE batch_rows SET ${patch.join(', ')} WHERE batch_id = $1 AND idx = $2
     RETURNING corrected_text, rescore_score, rescore_verdict, rescore_findings, excluded`,
    values
  );

  // The stored batch statistics are now out of date. Mark them as being rebuilt
  // and bump the version, so a recompute that started before this edit is discarded.
  await pool.query(
    `UPDATE batches SET stats_state = 'recomputing', stats_version = stats_version + 1 WHERE id = $1`,
    [id]
  );

  const row = result.rows[0];
  return NextResponse.json({
    ok: true,
    correctedText: row.corrected_text ?? null,
    rescore: clearedRescore || !row.rescore_verdict
      ? null
      : {
          score: row.rescore_score,
          verdict: row.rescore_verdict,
          findings: row.rescore_findings ?? []
        },
    excluded: Boolean(row.excluded),
    statsState: 'recomputing',
    note: batch.kind === 'audio' ? 'إعادة الفحص بتغطي فحوصات النص، مش قياسات الصوت.' : null
  });
}
