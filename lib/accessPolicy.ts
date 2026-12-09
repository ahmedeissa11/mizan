import { createHash, timingSafeEqual } from 'node:crypto';

export type AccessMode = 'read' | 'write';
export type AccessDecision = 'ok' | 'not_found' | 'forbidden';

export interface BatchAccessInfo {
  ownerId: string | null;
  isDemo: boolean;
  editTokenHash: string | null;
}

export const sha256Hex = (value: string): string => createHash('sha256').update(value).digest('hex');

export function editCookieName(batchId: string): string {
  return `mz_edit_${batchId.slice(0, 16)}`;
}

function tokenMatches(token: string | null | undefined, hash: string | null): boolean {
  if (!token || !hash) return false;
  const a = Buffer.from(sha256Hex(token), 'hex');
  const b = Buffer.from(hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * One rule for every web route:
 * - the demo batch can be read by anyone and changed by nobody;
 * - a batch with an owner is visible and editable only to that owner (others see "not found");
 * - an anonymous batch can be read through its unguessable id, but only the browser that
 *   created it (it holds the edit token) can change it.
 */
export function decideAccess(
  info: BatchAccessInfo | null,
  ctx: { userId: string | null; editToken: string | null },
  mode: AccessMode
): AccessDecision {
  if (!info) return 'not_found';
  if (info.isDemo) return mode === 'read' ? 'ok' : 'forbidden';
  if (info.ownerId) return ctx.userId === info.ownerId ? 'ok' : 'not_found';
  if (mode === 'read') return 'ok';
  return tokenMatches(ctx.editToken, info.editTokenHash) ? 'ok' : 'forbidden';
}
