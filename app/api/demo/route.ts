import { NextResponse } from 'next/server';
import { ensureDemoBatch } from '@/lib/repo';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const id = await ensureDemoBatch();
    return NextResponse.json({ id });
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
