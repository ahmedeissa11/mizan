import { describe, expect, it } from 'vitest';
import {
  checkToken,
  expiryFor,
  hashToken,
  newRawToken,
  TOKEN_TTL_MINUTES,
  type EmailTokenRow
} from '../lib/emailTokens';

const now = new Date('2026-12-08T10:00:00Z');
const row = (over: Partial<EmailTokenRow> = {}): EmailTokenRow => ({
  userId: 'u_test',
  purpose: 'verify',
  expiresAt: new Date('2026-12-09T10:00:00Z'),
  usedAt: null,
  ...over
});

describe('email token rules', () => {
  it('issues url-safe tokens that are long and unique', () => {
    const tokens = new Set(Array.from({ length: 50 }, () => newRawToken()));
    expect(tokens.size).toBe(50);
    for (const token of tokens) {
      expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    }
  });

  it('stores only a hash, and the hash is stable but not the token', () => {
    const token = newRawToken();
    expect(hashToken(token)).toHaveLength(64);
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toContain(token);
    expect(hashToken(token)).not.toBe(hashToken(newRawToken()));
  });

  it('sets a shorter life for reset than for verification', () => {
    expect(TOKEN_TTL_MINUTES.verify).toBe(24 * 60);
    expect(TOKEN_TTL_MINUTES.reset).toBe(60);
    expect(expiryFor('reset', now).getTime() - now.getTime()).toBe(60 * 60 * 1000);
    expect(expiryFor('verify', now).getTime() - now.getTime()).toBe(24 * 60 * 60 * 1000);
  });

  it('accepts a fresh token of the right purpose', () => {
    expect(checkToken(row(), 'verify', now)).toEqual({ ok: true });
  });

  it('rejects an unknown token', () => {
    expect(checkToken(null, 'verify', now)).toEqual({ ok: false, problem: 'unknown' });
  });

  it('rejects a token that was already used', () => {
    expect(checkToken(row({ usedAt: new Date('2026-12-08T09:00:00Z') }), 'verify', now)).toEqual({
      ok: false,
      problem: 'used'
    });
  });

  it('rejects an expired token, including at the exact expiry instant', () => {
    expect(checkToken(row({ expiresAt: new Date('2026-12-08T09:59:59Z') }), 'verify', now)).toEqual({
      ok: false,
      problem: 'expired'
    });
    expect(checkToken(row({ expiresAt: now }), 'verify', now)).toEqual({ ok: false, problem: 'expired' });
    expect(checkToken(row({ expiresAt: new Date(now.getTime() + 1) }), 'verify', now)).toEqual({ ok: true });
  });

  it('rejects a reset token presented as a verification token and the other way round', () => {
    expect(checkToken(row({ purpose: 'reset' }), 'verify', now)).toEqual({ ok: false, problem: 'wrong-purpose' });
    expect(checkToken(row({ purpose: 'verify' }), 'reset', now)).toEqual({ ok: false, problem: 'wrong-purpose' });
  });

  it('reports the first failing rule when several apply', () => {
    const used = new Date('2026-12-08T08:00:00Z');
    expect(checkToken(row({ usedAt: used, expiresAt: new Date('2026-12-08T08:00:00Z') }), 'verify', now)).toEqual({
      ok: false,
      problem: 'used'
    });
  });
});
