import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { analyzeBatch } from '../lib/checks';

// Ahmed's own 50-row file, unchanged, plus the expectations derived from his review.
const dir = path.join(__dirname, 'fixtures');
const csv = readFileSync(path.join(dir, 'ahmed-50.csv'), 'utf8').replace(/^\uFEFF/, '');
const expectations = JSON.parse(readFileSync(path.join(dir, 'ahmed-50-expectations.json'), 'utf8')) as {
  rows: Record<string, {
    expectFindings?: string[];
    expectNoFindings?: string[];
    expectVerdict?: 'pass' | 'fail';
    expectDialect?: string;
    expectNoDeduction?: boolean;
  }>;
};

const lines = csv.split(/\r?\n/).filter(Boolean).slice(1);
const ids = lines.map((line) => line.split(',')[0]);
const texts = lines.map((line) => {
  const rest = line.slice(line.indexOf(',') + 1).trim();
  return rest.replace(/^"|"$/g, '').replace(/""/g, '"');
});
const result = analyzeBatch(texts.map((text) => ({ text })), 'text', 'ahmed-50.csv');

describe('the 50-row file from Ahmed', () => {
  it('reads every row', () => {
    expect(result.rows).toHaveLength(50);
    expect(ids[0]).toBe('T001');
    expect(ids[49]).toBe('T050');
  });

  for (const [id, expected] of Object.entries(expectations.rows)) {
    const index = ids.indexOf(id);
    it(`${id}: matches his review`, () => {
      expect(index).toBeGreaterThanOrEqual(0);
      const row = result.rows[index];
      const codes = row.findings.map((finding) => finding.code);
      for (const code of expected.expectFindings ?? []) expect(codes).toContain(code);
      for (const code of expected.expectNoFindings ?? []) expect(codes).not.toContain(code);
      if (expected.expectVerdict) expect(row.verdict).toBe(expected.expectVerdict);
      if (expected.expectDialect) expect(row.metrics.dialect.lean).toBe(expected.expectDialect);
      if (expected.expectNoDeduction) {
        const deducted = row.findings.reduce((sum, finding) => sum + (finding.points ?? 0), 0);
        expect(deducted).toBe(0);
        expect(row.score).toBe(100);
      }
    });
  }
});
