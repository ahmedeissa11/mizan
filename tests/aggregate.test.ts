import { describe, expect, it } from 'vitest';
import { aggregate, effectiveRow } from '../lib/aggregate';
import type { RowResult } from '../lib/types';

const row = (index: number, score: number, verdict: 'pass' | 'fail', extra: Partial<RowResult> = {}): RowResult => ({
  index,
  text: 'سطر',
  score,
  verdict,
  findings: [],
  metrics: {} as RowResult['metrics'],
  ...extra
});

describe('aggregate', () => {
  it('counts original rows when nothing changed', () => {
    const result = aggregate([row(0, 100, 'pass'), row(1, 40, 'fail')]);
    expect(result.rows).toBe(2);
    expect(result.pass).toBe(1);
    expect(result.fail).toBe(1);
    expect(result.acceptance).toBe(50);
    expect(result.avgScore).toBe(70);
    expect(result.changed).toBe(0);
  });

  it('uses the re-checked verdict after a fix', () => {
    const fixed = row(1, 40, 'fail', { rescoreScore: 94, rescoreVerdict: 'pass', rescoreFindings: [] });
    const result = aggregate([row(0, 100, 'pass'), fixed]);
    expect(result.pass).toBe(2);
    expect(result.fail).toBe(0);
    expect(result.acceptance).toBe(100);
    expect(result.changed).toBe(1);
    expect(effectiveRow(fixed).score).toBe(94);
  });

  it('drops excluded rows from the numbers', () => {
    const result = aggregate([row(0, 100, 'pass'), row(1, 20, 'fail', { excluded: true })]);
    expect(result.rows).toBe(1);
    expect(result.pass).toBe(1);
    expect(result.excluded).toBe(1);
    expect(result.acceptance).toBe(100);
  });

  it('handles an empty batch', () => {
    expect(aggregate([]).acceptance).toBe(0);
    expect(aggregate([]).avgScore).toBe(0);
  });
});
