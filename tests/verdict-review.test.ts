import { describe, expect, it } from 'vitest';
import { analyzeBatch, detectBatchMode, isSingleToken, SINGLE_TOKEN_REASON } from '../lib/checks';
import { summarize } from '../lib/checks/score';
import { aggregate } from '../lib/aggregate';
import { EXPORT_COLUMNS, selectExportRows, toExportRecord, verdictReason } from '../lib/exportRows';
import type { RowResult } from '../lib/types';

const sentence = 'ذهبت إلى المكتبة صباح اليوم لاستعارة كتاب جديد عن تاريخ العلوم عند العرب.';

describe('a one-word row: review, not pass and not fail', () => {
  it('gives review in sentence mode with the exact reason, and no extra penalty', () => {
    const result = analyzeBatch([{ text: 'تمام' }], 'text', 'words.csv');
    const row = result.rows[0];
    expect(row.verdict).toBe('review');
    // Only the shape warning is deducted: the review flag itself costs nothing.
    expect(row.score).toBe(94);
    const flag = row.findings.find((f) => f.code === 'shape.single_token');
    expect(flag?.points).toBe(0);
    expect(flag?.message).toBe(SINGLE_TOKEN_REASON);
    expect(SINGLE_TOKEN_REASON).toBe('السطر قصير جدًا ولا يوفر سياقًا كافيًا لتقييم جودة المحتوى');
  });

  it('does not flag the same word in word-list mode', () => {
    const result = analyzeBatch([{ text: 'تمام' }], 'text', 'words.csv', 'words');
    const row = result.rows[0];
    expect(row.findings.map((f) => f.code)).not.toContain('shape.single_token');
    expect(row.verdict).toBe('pass');
    expect(row.score).toBe(94);
  });

  it('leaves a normal sentence alone', () => {
    const result = analyzeBatch([{ text: sentence }], 'text', 'sentences.csv');
    expect(result.rows[0].verdict).toBe('pass');
    expect(result.rows[0].score).toBe(100);
    expect(result.rows[0].findings.map((f) => f.code)).not.toContain('shape.single_token');
  });

  it('still fails a single word that breaks a hard rule', () => {
    // A blocking finding wins over review: one rude word is still a failure.
    const result = analyzeBatch([{ text: 'كس' }], 'text', 'x.csv');
    expect(result.rows[0].verdict).toBe('fail');
  });
});

describe('the batch mode is decided from the rows and can be changed', () => {
  it('reads a list of single words as a word list', () => {
    expect(detectBatchMode(['كتاب', 'قلم', 'ورقة', 'مكتب', 'باب', 'شباك', 'كرسي', 'طاولة'])).toBe('words');
  });

  it('reads ordinary sentences as sentences', () => {
    expect(detectBatchMode([sentence, sentence, sentence, sentence, sentence, sentence])).toBe('sentences');
  });

  it('does not switch mode on a tiny batch', () => {
    expect(detectBatchMode(['كتاب', 'قلم', 'باب'])).toBe('sentences');
  });

  it('knows what a single token is', () => {
    expect(isSingleToken('تمام')).toBe(true);
    expect(isSingleToken('  تمام  ')).toBe(true);
    expect(isSingleToken('تمام يا باشا')).toBe(false);
    expect(isSingleToken('   ')).toBe(false);
  });
});

describe('three verdict states in the numbers and the export', () => {
  const rows = analyzeBatch(
    [{ text: sentence }, { text: 'تمام' }, { text: 'كس' }],
    'text',
    'mixed.csv'
  ).rows;

  it('counts review separately and never as a pass or a failure', () => {
    const summary = summarize(rows, 'text');
    expect(summary.total).toBe(3);
    expect(summary.pass).toBe(1);
    expect(summary.review).toBe(1);
    expect(summary.fail).toBe(1);
    expect(summary.pass + summary.review + summary.fail).toBe(summary.total);
    // The pass rate is passes over all rows: a review row is not a pass.
    expect(summary.passRate).toBeCloseTo(33.3, 1);
  });

  it('counts review separately after review work', () => {
    const stats = aggregate(rows);
    expect(stats.pass).toBe(1);
    expect(stats.review).toBe(1);
    expect(stats.fail).toBe(1);
    expect(stats.pass + stats.review + stats.fail).toBe(stats.rows);
  });

  it('exports the verdict and its reason in a column', () => {
    const review = rows.find((row) => row.verdict === 'review') as RowResult;
    expect(EXPORT_COLUMNS).toContain('verdict');
    expect(EXPORT_COLUMNS).toContain('verdict_reason');
    const record = toExportRecord(review);
    expect(record.verdict).toBe('review');
    expect(record.verdict_reason).toBe(SINGLE_TOKEN_REASON);
    // A passing row carries no verdict reason.
    const pass = rows.find((row) => row.verdict === 'pass') as RowResult;
    expect(toExportRecord(pass).verdict_reason).toBe('');
    expect(verdictReason(pass)).toBe('');
  });

  it('keeps a review row out of the failed-only export', () => {
    const failed = selectExportRows(rows, { scope: 'fail' });
    expect(failed).toHaveLength(1);
    expect(failed[0].verdict).toBe('fail');
    const all = selectExportRows(rows, { scope: 'all' });
    expect(all).toHaveLength(3);
  });
});
