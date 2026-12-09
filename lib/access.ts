import { randomBytes } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getCurrentUser } from './auth';
import { ensureSchema, getPool } from './db';
import { DEMO_BATCH_ID } from './repo';
import { decideAccess, editCookieName, sha256Hex, type AccessDecision, type AccessMode, type BatchAccessInfo } from './accessPolicy';

async function loadInfo(id: string): Promise<BatchAccessInfo | null> {
  await ensureSchema();
  const res = await getPool().query('SELECT owner_id, is_demo, edit_token_hash FROM batches WHERE id = $1', [id]);
  if (!res.rowCount) return null;
  const row = res.rows[0];
  return { ownerId: row.owner_id ?? null, isDemo: Boolean(row.is_demo) || id === DEMO_BATCH_ID, editTokenHash: row.edit_token_hash ?? null };
}

export async function checkBatchAccess(id: string, mode: AccessMode): Promise<AccessDecision> {
  const info = await loadInfo(id);
  if (!info) return 'not_found';
  const user = info.ownerId ? await getCurrentUser().catch(() => null) : null;
  let editToken: string | null = null;
  if (mode === 'write' && !info.ownerId && !info.isDemo) {
    editToken = (await cookies()).get(editCookieName(id))?.value ?? null;
  }
  return decideAccess(info, { userId: user?.id ?? null, editToken }, mode);
}

/** Returns an error response when the caller may not use the batch, otherwise null. */
export async function denyUnlessAllowed(id: string, mode: AccessMode): Promise<NextResponse | null> {
  const decision = await checkBatchAccess(id, mode);
  if (decision === 'ok') return null;
  if (decision === 'forbidden') {
    return NextResponse.json({ error: 'مش مسموح تعدّل في الدفعة دي.' }, { status: 403 });
  }
  return NextResponse.json({ error: 'الدفعة مش موجودة.' }, { status: 404 });
}

/** Issues the edit token for an anonymous batch and sets it on the response. */
export async function grantEditToken(id: string, response: NextResponse): Promise<void> {
  const token = randomBytes(24).toString('hex');
  await getPool().query('UPDATE batches SET edit_token_hash = $2 WHERE id = $1 AND owner_id IS NULL', [id, sha256Hex(token)]);
  response.cookies.set(editCookieName(id), token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 30
  });
}
