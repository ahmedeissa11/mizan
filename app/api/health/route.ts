import { NextResponse } from 'next/server';
import { logError } from '@/lib/log';
import { getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const res = await getPool().query('SELECT 1 AS ok');
    return NextResponse.json({ ok: true, db: res.rows[0].ok === 1 });
  } catch (error) {
    logError('health', error);
    return NextResponse.json({ ok: false, db: false }, { status: 500 });
  }
}
