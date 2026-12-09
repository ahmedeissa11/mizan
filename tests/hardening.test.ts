import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain JS config module without types
import config from '../next.config.mjs';
import { serverError } from '../lib/log';

describe('security headers', () => {
  it('serves hardening headers on every page and no x-powered-by', async () => {
    expect(config.poweredByHeader).toBe(false);
    const rules = await config.headers!();
    const strict = rules.find((r: { source: string }) => r.source.includes('?!transcribe'))!;
    const keys = strict.headers.map((h: { key: string }) => h.key);
    for (const k of ['Content-Security-Policy', 'X-Frame-Options', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy']) {
      expect(keys).toContain(k);
    }
    const csp = strict.headers.find((h: { key: string }) => h.key === 'Content-Security-Policy')!.value;
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toMatch(/(?<!wasm-)unsafe-eval/);
  });
});

describe('serverError', () => {
  it('hides database and library messages but keeps our own Arabic messages', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const leaked = await serverError('t', new Error('connection to server at "10.0.0.1" failed')).json();
    expect(JSON.stringify(leaked)).not.toContain('10.0.0.1');
    expect(leaked.ref).toMatch(/^[0-9a-f]{8}$/);
    const own = await serverError('t', new Error('الملف مش مدعوم.')).json();
    expect(own.error).toBe('الملف مش مدعوم.');
    expect(spy).toHaveBeenCalled();
    spy.mockRestore();
  });
});
