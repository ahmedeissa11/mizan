import { NextResponse } from 'next/server';
import { resumeStalledBatches } from '@/lib/resume';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Daily job: finish batches whose browser closed, fail the hopeless ones. Needs CRON_SECRET. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const result = await resumeStalledBatches();
  return NextResponse.json({ ok: true, ...result });
}
