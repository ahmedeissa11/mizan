import { NextResponse } from 'next/server';
import { logError } from '@/lib/log';
import { getPool } from '@/lib/db';
import { mailProvider } from '@/lib/email';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const res = await getPool().query('SELECT 1 AS ok');
    // The transport name only, never a credential: enough to see whether sign-in mail can send.
    return NextResponse.json({ ok: true, db: res.rows[0].ok === 1, mail: mailProvider() });
  } catch (error) {
    logError('health', error);
    return NextResponse.json({ ok: false, db: false }, { status: 500 });
  }
}
