import { NextResponse } from 'next/server';
import { getPool } from '@/lib/db';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const res = await getPool().query('SELECT 1 AS ok');
    return NextResponse.json({ ok: true, db: res.rows[0].ok === 1 });
  } catch (error) {
    return NextResponse.json({ ok: false, db: false, error: (error as Error).message }, { status: 500 });
  }
}
