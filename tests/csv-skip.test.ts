import { describe, expect, it } from 'vitest';
import { extractTextsFromCsv, extractTextsFromJsonl } from '../lib/csv';

describe('extraction is never silent', () => {
  it('keeps interior blank lines as empty rows and reports the trailing one', () => {
    const csv = 'text\nسطر فيه كلام كتير هنا\n\n   \nسطر تاني فيه كلام كتير\n\n';
    const out = extractTextsFromCsv(csv);
    expect(out.texts).toEqual(['سطر فيه كلام كتير هنا', '', '', 'سطر تاني فيه كلام كتير']);
    expect(out.skipped).toBe(1);
    expect(out.skippedReason).toContain('سطر فاضي');
  });

  it('keeps a row whose text cell is empty when the row has other content', () => {
    const out = extractTextsFromCsv('id,text\n1,\n2,سطر فيه كلام كتير هنا\n');
    expect(out.texts).toEqual(['', 'سطر فيه كلام كتير هنا']);
    expect(out.skipped).toBe(0);
  });

  it('reports interior blank JSONL lines and malformed ones', () => {
    const blank = extractTextsFromJsonl('{"text":"سطر فيه كلام كتير"}\n\n{"text":"سطر تاني"}\n');
    expect(blank.texts).toEqual(['سطر فيه كلام كتير', 'سطر تاني']);
    expect(blank.skipped).toBe(1);
    const broken = extractTextsFromJsonl('{"text":"سطر"}\n{not json\n');
    expect(broken.skipped).toBe(1);
    expect(broken.skippedReason).toContain('JSON');
  });
});

describe('a file with no text column is refused, not guessed', () => {
  it('refuses a multi-column CSV whose header has no text column', () => {
    const out = extractTextsFromCsv('a,b\n1,2\n3,4\n');
    expect(out.texts).toEqual([]);
    expect(out.problem).toContain('مفيش عمود نص');
    expect(out.problem).toContain('a · b');
  });

  it('still accepts a single-column file with no header', () => {
    const out = extractTextsFromCsv('سطر فيه كلام عربي كتير\nسطر تاني فيه كلام عربي\n');
    expect(out.problem).toBeNull();
    expect(out.texts).toHaveLength(2);
  });

  it('refuses JSONL whose lines carry several string fields and no text key', () => {
    const out = extractTextsFromJsonl('{"id":"x","body":"سطر"}\n{"id":"y","body":"سطر تاني"}\n');
    expect(out.texts).toEqual([]);
    expect(out.problem).toContain('مفيش عمود نص');
  });

  it('counts a line with no text key as skipped when other lines are fine', () => {
    const out = extractTextsFromJsonl('{"text":"سطر فيه كلام"}\n{"id":"x","body":"سطر"}\n');
    expect(out.texts).toEqual(['سطر فيه كلام']);
    expect(out.skipped).toBe(1);
    expect(out.skippedReason).toContain('مفتاح نص');
  });
});
