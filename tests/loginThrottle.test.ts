import { describe, expect, it } from 'vitest';
import { LOGIN_FAILURE_LIMIT, decideThrottle, throttleKeys } from '../lib/loginThrottle';

describe('login throttle', () => {
  it('allows attempts below the limit', () => {
    expect(decideThrottle(0).blocked).toBe(false);
    expect(decideThrottle(LOGIN_FAILURE_LIMIT - 1).blocked).toBe(false);
  });
  it('blocks at the limit and reports a retry time inside the window', () => {
    const s = decideThrottle(LOGIN_FAILURE_LIMIT, LOGIN_FAILURE_LIMIT, 15, new Date('2026-12-09T10:07:30Z'));
    expect(s.blocked).toBe(true);
    expect(s.retryAfterSeconds).toBe(450);
  });
  it('hashes keys so no plain email or IP is stored', () => {
    const keys = throttleKeys('a@b.com', '1.2.3.4');
    expect(keys).toHaveLength(2);
    expect(keys.join('')).not.toContain('a@b.com');
    expect(keys.join('')).not.toContain('1.2.3.4');
  });
});
