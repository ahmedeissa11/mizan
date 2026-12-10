import { describe, expect, it } from 'vitest';
import { analyzeRepetition } from '../lib/checks/repetition';
import { findPii } from '../lib/checks/pii';

const codes = (text: string) => analyzeRepetition(text).findings.map((finding) => finding.code);

describe('repetition of a single word or a short phrase', () => {
  it('flags the same word three times in a row', () => {
    expect(codes('النهاردة النهاردة النهاردة الجو حلو وخرجنا نتمشى على النيل')).toContain('repetition.run');
    expect(codes('حلو حلو حلو الجو النهاردة وخرجنا نتمشى على كورنيش النيل بدرى')).toContain('repetition.run');
  });

  it('flags a two-word phrase three times in a row', () => {
    const found = codes('الجو حلو الجو حلو الجو حلو وخرجنا نتمشى على كورنيش النيل');
    expect(found.some((code) => code === 'repetition.run' || code === 'repetition.ngram')).toBe(true);
  });

  it('leaves rhetorical repetition alone', () => {
    expect(codes('الجو حلو جدا جدا النهاردة وخرجنا نتمشى على كورنيش النيل مع اصحابنا')).not.toContain('repetition.run');
    // Emphasis words are style even three times; the fourth is padding.
    expect(codes('انا مبسوط جدا جدا جدا النهاردة وخرجنا نتمشى على كورنيش النيل')).not.toContain('repetition.run');
    expect(codes('انا مبسوط جدا جدا جدا جدا النهاردة وخرجنا نتمشى على كورنيش النيل')).toContain('repetition.run');
  });

  it('does not double-charge a line the 3-gram rule already caught', () => {
    const found = codes('الجو حلو النهاردة الجو حلو النهاردة الجو حلو النهاردة بجد');
    expect(found).toContain('repetition.ngram');
    expect(found).not.toContain('repetition.run');
  });

  it('ignores one-letter words and numbers', () => {
    expect(codes('1 1 1 و و و في الشغل النهاردة الصبح بدري جدا')).not.toContain('repetition.run');
  });
});

describe('email with a space around the @', () => {
  it('finds an address typed by hand with spaces', () => {
    const hits = findPii('ابعتلي على ahmed. mohamed @gmail.com بكرة الصبح');
    expect(hits.some((hit) => hit.type === 'email')).toBe(true);
  });

  it('still finds a normal address', () => {
    const hits = findPii('ابعتلي على ahmed.mohamed@gmail.com بكرة الصبح');
    expect(hits.some((hit) => hit.type === 'email')).toBe(true);
  });
});
