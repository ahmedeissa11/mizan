import { describe, expect, it } from 'vitest';
import { decideAccess, sha256Hex } from '../lib/accessPolicy';

const anon = { ownerId: null, isDemo: false, editTokenHash: sha256Hex('tok') };
const owned = { ownerId: 'u1', isDemo: false, editTokenHash: null };
const demo = { ownerId: null, isDemo: true, editTokenHash: null };
const none = { userId: null, editToken: null };

describe('decideAccess', () => {
  it('missing batch is not found', () => expect(decideAccess(null, none, 'read')).toBe('not_found'));
  it('demo is readable by anyone and writable by nobody', () => {
    expect(decideAccess(demo, none, 'read')).toBe('ok');
    expect(decideAccess(demo, { userId: 'u1', editToken: 'tok' }, 'write')).toBe('forbidden');
  });
  it('owned batch is hidden from other users and visitors', () => {
    expect(decideAccess(owned, { userId: 'u2', editToken: null }, 'read')).toBe('not_found');
    expect(decideAccess(owned, none, 'write')).toBe('not_found');
    expect(decideAccess(owned, { userId: 'u1', editToken: null }, 'write')).toBe('ok');
    expect(decideAccess(owned, { userId: 'u1', editToken: null }, 'read')).toBe('ok');
  });
  it('anonymous batch: read by link, write only with the edit token', () => {
    expect(decideAccess(anon, none, 'read')).toBe('ok');
    expect(decideAccess(anon, none, 'write')).toBe('forbidden');
    expect(decideAccess(anon, { userId: null, editToken: 'wrong' }, 'write')).toBe('forbidden');
    expect(decideAccess(anon, { userId: null, editToken: 'tok' }, 'write')).toBe('ok');
  });
  it('legacy anonymous batch without a token is not writable', () => {
    expect(decideAccess({ ownerId: null, isDemo: false, editTokenHash: null }, { userId: null, editToken: 'x' }, 'write')).toBe('forbidden');
  });
});
