import { describe, expect, it } from 'vitest';
import { detectDialect } from '../lib/checks/dialect';
import { analyzeRepetition } from '../lib/checks/repetition';

// Each test comes from a row that disagreed with the independent ground truth in the baseline
// run of 9 Dec 2026 (benchmark/v1/runs/baseline.json).
describe('dialect: ordinary connectors are not evidence of MSA', () => {
  it('keeps a clear Egyptian row Egyptian although it has في، من، على', () => {
    const signal = detectDialect('احنا كنا قاعدين في القهوة بنتكلم عن الشغل الجديد اللي هنبدأ فيه الأسبوع الجاي.');
    expect(signal.lean).toBe('egyptian');
  });

  it('keeps a clear Gulf row Gulf', () => {
    expect(detectDialect('الحين بنراجع الملفات وبعدين نروح نتغدى مع الفريق كله على القهوة.').lean).toBe('gulf');
  });

  it('still reads a formal sentence as MSA', () => {
    expect(detectDialect('يجب على الفريق مراجعة جميع الملفات قبل نهاية الأسبوع الحالي.').lean).toBe('msa');
  });

  it('falls back to MSA only when there is no dialect marker at all', () => {
    expect(detectDialect('الملف مفتوح والتقرير مكتوب والبيانات محفوظة في مكان واحد بعيد.').lean).toBe('msa');
  });
});

describe('repetition: one finding per problem', () => {
  it('charges a duplicated sentence once, as the sentence rule', () => {
    const { findings } = analyzeRepetition('التقرير جاهز للمراجعة النهائية. التقرير جاهز للمراجعة النهائية.');
    const codes = findings.map((f) => f.code);
    expect(codes).toEqual(['repetition.repeated_sentence']);
    expect(findings.reduce((sum, f) => sum + f.points, 0)).toBe(6);
  });

  it('charges a sentence repeated three times once, as padding', () => {
    const { findings } = analyzeRepetition('البيانات ناقصة في الملف ده. البيانات ناقصة في الملف ده. البيانات ناقصة في الملف ده.');
    expect(findings.map((f) => f.code)).toEqual(['repetition.padding']);
    expect(findings[0].points).toBe(15);
  });

  it('still flags repetition inside one sentence', () => {
    const { findings } = analyzeRepetition('بدأ الاجتماع في الصباح ثم ناقش الفريق الخطة، وبعد ذلك بدأ الاجتماع في الصباح.');
    expect(findings.map((f) => f.code)).toContain('repetition.ngram');
  });
});
