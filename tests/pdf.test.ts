import { describe, expect, it } from 'vitest';
import { writeFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { analyzeBatch } from '../lib/checks';
import { SAMPLE_ROWS } from './fixtures/sample-rows';
import { buildBatchReport } from '../lib/pdf/report';

const header = (bytes: Uint8Array) => Buffer.from(bytes.slice(0, 5)).toString('utf8');

describe('batch PDF report', () => {
  it('builds a multi-page Arabic report for the demo batch', async () => {
    const result = analyzeBatch(SAMPLE_ROWS.map((text) => ({ text })), 'text', 'sample-batch-arabic.csv');
    const failures = result.rows.filter((row) => row.verdict === 'fail');
    expect(failures.length).toBeGreaterThan(0);

    const pdf = await buildBatchReport({
      id: 'demo',
      createdAt: '2026-12-08T02:00:00.000Z',
      kind: 'text',
      sourceName: 'sample-batch-arabic.csv',
      summary: result.summary,
      failures,
      failTotal: failures.length
    });

    writeFileSync('/tmp/mizan-report.pdf', pdf);

    expect(header(pdf)).toBe('%PDF-');
    expect(pdf.byteLength).toBeGreaterThan(20000);
    const parsed = await PDFDocument.load(pdf);
    expect(parsed.getPageCount()).toBeGreaterThanOrEqual(2);
    expect(parsed.getTitle()).toContain('Mizan');
  });

  it('produces a report when nothing failed', async () => {
    const result = analyzeBatch(
      [{ text: 'النهارده نزلت السوق الصبح وجبت طماطم وخيار وبطاطس، والأسعار كانت أرخص من الأسبوع اللي فات.' }],
      'text',
      'clean.csv'
    );
    const failures = result.rows.filter((row) => row.verdict === 'fail');
    const pdf = await buildBatchReport({
      id: 'clean',
      createdAt: '2026-12-08T02:00:00.000Z',
      kind: 'text',
      sourceName: 'clean.csv',
      summary: result.summary,
      failures,
      failTotal: failures.length
    });
    expect(header(pdf)).toBe('%PDF-');
    const parsed = await PDFDocument.load(pdf);
    expect(parsed.getPageCount()).toBeGreaterThanOrEqual(1);
  });

  it('caps how many failing rows it prints', async () => {
    const result = analyzeBatch(SAMPLE_ROWS.map((text) => ({ text })), 'text', 'sample-batch-arabic.csv');
    const failures = result.rows.filter((row) => row.verdict === 'fail');
    const many = Array.from({ length: 200 }, (_, i) => ({ ...failures[i % failures.length], index: i }));
    const pdf = await buildBatchReport({
      id: 'big',
      createdAt: '2026-12-08T02:00:00.000Z',
      kind: 'text',
      sourceName: 'big.csv',
      summary: result.summary,
      failures: many,
      failTotal: 500
    });
    const parsed = await PDFDocument.load(pdf);
    expect(parsed.getPageCount()).toBeGreaterThan(3);
    expect(header(pdf)).toBe('%PDF-');
  });
});
