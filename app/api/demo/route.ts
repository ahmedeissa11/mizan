import { NextResponse } from 'next/server';
import { serverError } from '@/lib/log';
import { ensureDemoBatch } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const id = await ensureDemoBatch();
    return NextResponse.json({ id });
  } catch (error) {
    return serverError('demo', error);
  }
}
