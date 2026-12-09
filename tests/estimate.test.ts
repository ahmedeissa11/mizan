import { describe, expect, it } from 'vitest';
import { MS_PER_ROW, OVERHEAD_MS, durationWording, estimateSeconds, remainingSeconds, shouldShowTimer } from '../lib/estimate';

// Measured on production on 9 Dec 2026 (upload + processing in one request).
const MEASURED: Array<[number, number]> = [
  [100, 2.3],
  [500, 3.5],
  [1500, 6.6]
];

describe('expected duration', () => {
  it('grows with the row count and never shrinks', () => {
    let previous = 0;
    for (const rows of [1, 10, 30, 100, 500, 1000, 5000, 20000]) {
      const seconds = estimateSeconds(rows);
      expect(seconds).toBeGreaterThanOrEqual(previous);
      previous = seconds;
    }
  });

  it('lands near the measured throughput', () => {
    for (const [rows, measured] of MEASURED) {
      const estimate = estimateSeconds(rows);
      expect(estimate).toBeGreaterThanOrEqual(measured * 0.7);
      expect(estimate).toBeLessThanOrEqual(measured * 1.6);
    }
  });

  it('keeps the floor for a tiny file instead of promising zero', () => {
    const floor = Math.ceil(OVERHEAD_MS / 1000);
    expect(estimateSeconds(1)).toBeGreaterThanOrEqual(floor);
    expect(estimateSeconds(1)).toBeLessThanOrEqual(floor + 1);
  });

  it('hides the timer where a countdown would be noise', () => {
    expect(shouldShowTimer(30)).toBe(false);
    expect(shouldShowTimer(1500)).toBe(true);
  });

  it('counts down from real progress, not from a fixed script', () => {
    const fast = remainingSeconds(1500, 750, 3000);
    const slow = remainingSeconds(1500, 750, 30000);
    expect(slow).toBeGreaterThan(fast);
    expect(remainingSeconds(1500, 1500, 5000)).toBe(0);
    expect(fast).toBeGreaterThan(0);
  });

  it('words the numbers the way the site talks', () => {
    expect(durationWording(2)).toBe('ثواني معدودة');
    expect(durationWording(9)).toBe('حوالي 9 ثانية');
    expect(durationWording(62)).toBe('حوالي دقيقة و2 ثانية');
    expect(MS_PER_ROW).toBeGreaterThan(0);
  });
});
