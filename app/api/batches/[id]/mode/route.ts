import { NextResponse } from 'next/server';
import { denyUnlessAllowed } from '@/lib/access';
import { getBatchMeta, setBatchMode } from '@/lib/repo';
import { serverError } from '@/lib/log';
import type { BatchMode } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

/**
 * Changes how a batch is judged: running sentences, or a list of single words.
 * Only the verdict of one-token rows changes; the row text is never touched.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const body = (await request.json().catch(() => ({}))) as { mode?: string };
    const mode: BatchMode | null = body.mode === 'words' ? 'words' : body.mode === 'sentences' ? 'sentences' : null;
    if (!mode) return NextResponse.json({ error: 'الوضع لازم يكون sentences أو words.' }, { status: 400 });

    const batch = await getBatchMeta(id).catch(() => null);
    if (!batch) return NextResponse.json({ error: 'الدفعة مش موجودة.' }, { status: 404 });

    const denied = await denyUnlessAllowed(id, 'write');
    if (denied) return denied;

    const done = await setBatchMode(id, mode);
    if (!done.ok) {
      const message =
        done.reason === 'audio'
          ? 'تغيير الوضع متاح للدفعات النصية بس.'
          : done.reason === 'demo'
            ? 'الدفعة التجريبية مش بتتغير.'
            : 'الدفعة مش موجودة.';
      return NextResponse.json({ error: message }, { status: 400 });
    }
    const after = await getBatchMeta(id);
    return NextResponse.json({
      ok: true,
      mode,
      summary: after?.summary ?? null,
      passCount: after?.passCount ?? 0,
      reviewCount: after?.reviewCount ?? 0,
      failCount: after?.failCount ?? 0
    });
  } catch (error) {
    return serverError('batch-mode', error);
  }
}
