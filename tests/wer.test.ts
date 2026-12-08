import { describe, expect, it } from 'vitest';
import { charErrorRate, normalizeArabic, pct, wordErrorRate } from '../lib/wer';

describe('arabic normalisation', () => {
  it('strips diacritics, tatweel and punctuation', () => {
    expect(normalizeArabic('كَتَبَ الطَّالِبُ، الدَّرْسَ.')).toBe('كتب الطالب الدرس');
    expect(normalizeArabic('مـحـمـد')).toBe('محمد');
  });

  it('unifies alef, ya and ta marbuta forms', () => {
    expect(normalizeArabic('إحنا أصحاب الآثار على المدرسة')).toBe(normalizeArabic('احنا اصحاب الاثار علي المدرسه'));
  });

  it('maps Arabic-Indic digits and drops bidi marks', () => {
    expect(normalizeArabic('رقم ٢٠٢٦\u200f')).toBe('رقم 2026');
  });
});

describe('word error rate', () => {
  it('is zero for identical text', () => {
    const r = wordErrorRate('النهارده الجو حلو', 'النهارده الجو حلو');
    expect(r.rate).toBe(0);
    expect(r.ref).toBe(3);
  });

  it('counts one substitution over four words', () => {
    const r = wordErrorRate('النهارده الجو حلو قوي', 'النهارده الجو حلو خالص');
    expect(r.substitutions).toBe(1);
    expect(pct(r.rate)).toBe(25);
  });

  it('counts deletions and insertions', () => {
    expect(wordErrorRate('انا رايح البيت', 'انا رايح').deletions).toBe(1);
    expect(wordErrorRate('انا رايح', 'انا رايح البيت').insertions).toBe(1);
  });

  it('ignores spelling variants the normalisation covers', () => {
    expect(wordErrorRate('إحنا في المدرسة', 'احنا في المدرسه').rate).toBe(0);
  });
});

describe('character error rate', () => {
  it('is zero for identical text', () => {
    expect(charErrorRate('كلام عربي', 'كلام عربي').rate).toBe(0);
  });

  it('counts one wrong letter', () => {
    const r = charErrorRate('كتاب', 'كتات');
    expect(r.substitutions).toBe(1);
    expect(pct(r.rate)).toBe(25);
  });
});
