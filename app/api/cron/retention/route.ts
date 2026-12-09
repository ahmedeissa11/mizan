import { NextResponse } from 'next/server';
import { purgeAnonymousBatches } from '@/lib/deletion';

export const dynamic = 'force-dynamic';

/** Daily retention job (Vercel Cron sends Authorization: Bearer $CRON_SECRET). Refuses to run without the secret. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const deleted = await purgeAnonymousBatches();
  return NextResponse.json({ ok: true, deletedAnonymousBatches: deleted });
}
