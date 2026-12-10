import { describe, expect, it } from 'vitest';
import { selectExportRows, toExportRecord } from '../lib/exportRows';
import { buildReviewPatch } from '../lib/reviewPatch';
import { neutralizeFormula, toCsv } from '../lib/csv';
import type { RowResult } from '../lib/types';

const row = (index: number, extra: Partial<RowResult> = {}): RowResult => ({
  index,
  text: 'سطر أصلي',
  score: 40,
  verdict: 'fail',
  findings: [],
  metrics: { chars: 10, words: 2, dialect: { lean: 'egyptian', confidence: 0.6 } } as unknown as RowResult['metrics'],
  ...extra
});

describe('export selection', () => {
  it('never exports excluded rows unless asked', () => {
    const rows = [row(0), row(1, { excluded: true })];
    expect(selectExportRows(rows, { scope: 'all' }).map((r) => r.index)).toEqual([0]);
    expect(selectExportRows(rows, { scope: 'all', includeExcluded: true }).map((r) => r.index)).toEqual([0, 1]);
  });

  it('keeps only failing rows when the scope says so', () => {
    const rows = [row(0, { verdict: 'pass', score: 100 }), row(1), row(2, { excluded: true })];
    expect(selectExportRows(rows, { scope: 'fail' }).map((r) => r.index)).toEqual([1]);
  });

  it('exports the original text and the correction side by side', () => {
    const record = toExportRecord(row(0, { correctedText: 'سطر مصحّح', rescoreVerdict: 'pass', rescoreScore: 100 }));
    expect(record.text).toBe('سطر أصلي');
    expect(record.corrected).toBe('سطر مصحّح');
    expect(record.rescored_verdict).toBe('pass');
    expect(record.score).toBe(40);
  });
});

describe('review patch', () => {
  it('never writes to the original text column', () => {
    const plan = buildReviewPatch({ correctedText: 'نص جديد' }, 2, { score: 100, verdict: 'pass', findings: [] });
    const assignments = plan.columns.join(' ');
    expect(assignments).toContain('corrected_text');
    expect(assignments).not.toMatch(/(^|[,\s])text\s*=/);
  });

  it('numbers parameters after the bound ones', () => {
    const plan = buildReviewPatch({ correctedText: 'x', excluded: true }, 2, { score: 90, verdict: 'pass', findings: [] });
    expect(plan.columns).toContain('corrected_text = $3');
    expect(plan.columns).toContain('excluded = $7');
    expect(plan.values).toHaveLength(5);
  });

  it('clears the re-check when the correction is removed', () => {
    const plan = buildReviewPatch({ correctedText: '' }, 2);
    expect(plan.columns.join(' ')).toContain('rescore_verdict = NULL');
    expect(plan.values).toEqual([null]);
  });
});

describe('csv safety', () => {
  it('neutralises cells a spreadsheet would run as a formula', () => {
    expect(neutralizeFormula('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)");
    expect(neutralizeFormula('+201000000000')).toBe("'+201000000000");
    expect(neutralizeFormula('@import')).toBe("'@import");
    expect(neutralizeFormula('-cmd|calc')).toBe("'-cmd|calc");
    expect(neutralizeFormula('\t=1+1')).toBe("'\t=1+1");
  });

  it('leaves real numbers and normal text alone', () => {
    expect(neutralizeFormula('-6')).toBe('-6');
    expect(neutralizeFormula('78.2')).toBe('78.2');
    expect(neutralizeFormula('سطر عربي')).toBe('سطر عربي');
  });

  it('quotes fields with commas and keeps the BOM for Excel', () => {
    const csv = toCsv([{ text: '=1+1', note: 'a,b' }], ['text', 'note']);
    expect(csv.startsWith('\uFEFF')).toBe(true);
    expect(csv).toContain("'=1+1");
    expect(csv).toContain('"a,b"');
  });
});
