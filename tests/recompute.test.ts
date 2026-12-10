import { describe, expect, it } from 'vitest';
import { recomputeStats } from '../lib/recompute';
import type { Finding, RowResult } from '../lib/types';

const finding = (code: string, check: Finding['check'], severity: Finding['severity'], points: number): Finding => ({
  code,
  check,
  severity,
  points,
  message: code
});


const row = (index: number, extra: Partial<RowResult> = {}): RowResult => ({
  index,
  text: `سطر ${index}`,
  score: 85,
  verdict: 'fail',
  findings: [finding('script.invisible_chars', 'script', 'major', 15)],
  metrics: { chars: 10, words: 2, dialect: { lean: 'egyptian', confidence: 0.5 } } as unknown as RowResult['metrics'],
  ...extra
});

describe('recompute stats', () => {
  it('counts only rows that are not excluded', () => {
    const stats = recomputeStats([row(0), row(1), row(2, { excluded: true })]);
    expect(stats.rows).toBe(2);
    expect(stats.excluded).toBe(1);
    expect(stats.summary.total).toBe(2);
    expect(stats.summary.pass + stats.summary.fail).toBe(2);
  });

  it('uses the re-checked verdict and counts the row once', () => {
    const stats = recomputeStats(
      [row(0, { correctedText: 'نص مصحّح', rescoreScore: 100, rescoreVerdict: 'pass', rescoreFindings: [] }), row(1)]
    );
    expect(stats.summary.total).toBe(2);
    expect(stats.summary.pass).toBe(1);
    expect(stats.summary.fail).toBe(1);
    expect(stats.changed).toBe(1);
    expect(stats.summary.topReasons.map((reason) => reason.code)).toEqual(['script.invisible_chars']);
  });

  it('replaces the whole summary instead of adding to it', () => {
    const once = recomputeStats([row(0)]);
    const twice = recomputeStats([row(0)]);
    expect(twice.summary).toEqual(once.summary);
    expect(twice.summary.total).toBe(1);
  });
});
