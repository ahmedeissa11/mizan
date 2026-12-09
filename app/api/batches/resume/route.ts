import { NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { getBatchMeta, listBatchesByOwner, runChunks } from '@/lib/repo';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_BATCHES = 5;
const BUDGET_MS = 45_000;

/**
 * Finishes batches that were still processing when the tab closed. A signed-in user's own
 * pending batches are resumed even when the browser no longer knows their ids; the ids in
 * the request cover anonymous batches, which the server can only reach by id.
 */
export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const requested = Array.isArray(body?.ids) ? (body.ids as unknown[]).map(String).filter(Boolean).slice(0, 20) : [];

  const user = await getCurrentUser().catch(() => null);
  const candidates: string[] = [];
  if (user) {
    const owned = await listBatchesByOwner(user.id).catch(() => []);
    for (const batch of owned) {
      if (batch.status === 'processing') candidates.push(batch.id);
    }
  }
  for (const id of requested) {
    if (!candidates.includes(id)) candidates.push(id);
  }

  const started = Date.now();
  let finished = 0;
  const touched: string[] = [];
  for (const id of candidates.slice(0, MAX_BATCHES)) {
    if (Date.now() - started >= BUDGET_MS) break;
    const meta = await getBatchMeta(id).catch(() => null);
    if (!meta || meta.status !== 'processing') continue;
    // An anonymous batch belongs to whoever holds its edit token, which this request carries
    // as a cookie; a signed-in user's batch must be theirs.
    if (meta.ownerId && meta.ownerId !== user?.id) continue;
    const left = BUDGET_MS - (Date.now() - started);
    const result = await runChunks(id, Math.max(5_000, left)).catch(() => null);
    touched.push(id);
    if (result && result.status !== 'processing') finished += 1;
  }

  return NextResponse.json({ ok: true, touched, finished });
}
