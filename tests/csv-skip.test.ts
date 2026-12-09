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
