import { describe, expect, it } from 'vitest';
import { analyzeBatch } from '../lib/checks';
import { analyzePii, asciiDigits, findPii } from '../lib/checks/pii';

const codes = (text: string) => analyzePii(text).findings.map((f) => f.code);

describe('PII with Arabic-Indic digits', () => {
  it('maps digits without changing length', () => {
    expect(asciiDigits('٠١٢٣٤٥٦٧٨٩۰۹')).toBe('012345678909');
  });
  it('finds an Egyptian mobile written in Arabic-Indic digits', () => {
    expect(codes('كلمني على ٠١٠١٢٣٤٥٦٧٨ بعد الضهر')).toContain('pii.phone');
  });
  it('finds a national id written in Arabic-Indic digits', () => {
    expect(codes('الرقم القومي ٢٩٨٠١٠١١٢٣٤٥٦٧ بتاعي')).toContain('pii.national_id');
  });
  it('reports the original characters in the span, masking cards and ids', () => {
    const [hit] = findPii('كلمني على ٠١٠١٢٣٤٥٦٧٨ بعد الضهر');
    expect(hit.text).toBe('٠١٠١٢٣٤٥٦٧٨');
    const masked = analyzePii('الرقم القومي ٢٩٨٠١٠١١٢٣٤٥٦٧ بتاعي').findings[0].span!.text;
    expect(masked).toBe('•••• 4567');
  });
  it('finds spaced international and local numbers', () => {
    expect(codes('رقمي +20 101 234 5678 ابعتلي')).toContain('pii.phone');
    expect(codes('كلمني 010 1234 5678 بعد الضهر')).toContain('pii.phone');
  });
  it('still ignores ordinary numbers', () => {
    expect(codes('اشتريت 3 كتب بـ 250 جنيه في 2026')).toEqual([]);
  });
});

describe('empty rows', () => {
  it('fail an empty or whitespace-only text row', () => {
    const r = analyzeBatch([{ text: '' }, { text: '   \n ' }, { text: 'أنا رايح الشغل دلوقتي وهرجع بدري' }], 'text', 't');
    expect(r.rows[0].verdict).toBe('fail');
    expect(r.rows[1].verdict).toBe('fail');
    expect(r.rows[0].findings.map((f) => f.code)).toContain('shape.empty');
    expect(r.rows[2].verdict).toBe('pass');
  });
});

describe('empty rows survive extraction', () => {
  it('keeps a CSV row whose text cell is empty when other cells exist', async () => {
    const { extractTextsFromCsv, extractTextsFromJsonl } = await import('../lib/csv');
    expect(extractTextsFromCsv('id,text\n1,\n2,سطر فيه كلام كتير هنا\n').texts).toEqual(['', 'سطر فيه كلام كتير هنا']);
    expect(extractTextsFromJsonl('{"id":1,"text":""}\n{"id":2,"text":"سطر فيه كلام"}\n').texts).toEqual(['', 'سطر فيه كلام']);
  });
});
