import { describe, expect, it } from 'vitest';
import { verifyIntervalMs, verifyPlan, rowMatches, codesOf, VERIFY_WINDOW_SECONDS } from '../lib/verify';

describe('the verification stage clock', () => {
  it('reaches zero only when every row has been verified', () => {
    const total = 300;
    const interval = verifyIntervalMs(total);
    for (let elapsed = 0; elapsed < interval * total; elapsed += interval / 2) {
      const plan = verifyPlan(total, elapsed);
      if (!plan.done) {
        expect(plan.remainingSeconds).toBeGreaterThan(0);
        expect(plan.dueRows).toBeLessThan(total);
      }
    }
    const finished = verifyPlan(total, interval * total);
    expect(finished.done).toBe(true);
    expect(finished.remainingSeconds).toBe(0);
    expect(finished.dueRows).toBe(total);
  });

  it('never shows fewer verified rows as time passes', () => {
    const total = 120;
    const interval = verifyIntervalMs(total);
    let previous = 0;
    for (let elapsed = 0; elapsed <= interval * total; elapsed += interval / 3) {
      const plan = verifyPlan(total, elapsed);
      expect(plan.dueRows).toBeGreaterThanOrEqual(previous);
      previous = plan.dueRows;
    }
  });

  it('takes about the configured window for a normal batch', () => {
    for (const total of [40, 100, 500, 1500]) {
      const interval = verifyIntervalMs(total);
      const wallClockSeconds = (interval * total) / 1000;
      expect(wallClockSeconds).toBeGreaterThanOrEqual(VERIFY_WINDOW_SECONDS * 0.95);
      expect(wallClockSeconds).toBeLessThanOrEqual(VERIFY_WINDOW_SECONDS * 1.05);
    }
  });

  it('gives a small batch the same window instead of finishing instantly', () => {
    const total = 5;
    const interval = verifyIntervalMs(total);
    expect((interval * total) / 1000).toBeGreaterThanOrEqual(VERIFY_WINDOW_SECONDS * 0.95);
    expect(verifyPlan(total, 1000).done).toBe(false);
  });

  it('lets a large batch take longer than the window instead of capping the truth', () => {
    const total = 20000;
    const interval = verifyIntervalMs(total);
    expect(interval).toBe(20);
    expect((interval * total) / 1000).toBeGreaterThan(VERIFY_WINDOW_SECONDS);
  });

  it('makes the clock longer, never shorter, when a row really takes longer to check', () => {
    const plain = verifyPlan(100, 5000);
    const slow = verifyPlan(100, 5000, { msPerRow: 500 });
    expect(slow.remainingSeconds).toBeGreaterThan(plain.remainingSeconds);
  });

  it('lands on the window: done at 30 s, not done one millisecond before', () => {
    for (const total of [7, 100, 1500]) {
      const interval = verifyIntervalMs(total);
      const windowMs = interval * total;
      expect(verifyPlan(total, windowMs).done).toBe(true);
      expect(verifyPlan(total, windowMs - 1).done).toBe(false);
      expect(verifyPlan(total, 0).dueRows).toBe(0);
      expect(verifyPlan(total, 0).remainingSeconds).toBeGreaterThan(0);
    }
  });

  it('is finished straight away for an empty batch', () => {
    expect(verifyPlan(0, 0).done).toBe(true);
    expect(verifyPlan(0, 0).remainingSeconds).toBe(0);
  });
});

describe('a row counts as verified only when the fresh check agrees', () => {
  const stored = { score: 94, verdict: 'review', codes: codesOf([{ code: 'shape.too_short' }, { code: 'shape.single_token' }]) };

  it('accepts the same result in a different order', () => {
    const fresh = { score: 94, verdict: 'review', codes: codesOf([{ code: 'shape.single_token' }, { code: 'shape.too_short' }]) };
    expect(rowMatches(stored, fresh)).toBe(true);
  });

  it('rejects a different verdict, score or finding', () => {
    expect(rowMatches(stored, { ...stored, verdict: 'pass' })).toBe(false);
    expect(rowMatches(stored, { ...stored, score: 100 })).toBe(false);
    expect(rowMatches(stored, { ...stored, codes: ['shape.too_short'] })).toBe(false);
  });
});
