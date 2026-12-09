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

import { analyzeProfanity, findPii } from '../lib/checks/pii';
import { analyzeScript } from '../lib/checks/text';

describe('profanity: ordinary words in ordinary sentences are not insults', () => {
  const harmless = [
    'كلب الحراسة كان قاعد جنب البوابة وما حدش قدر يدخل.',
    'شوفنا حمار وحشي في حديقة الحيوان والأطفال اتبسطوا جدًا.',
    'الأدب العربي القديم فيه قصايد كتير تستحق الدراسة والتحليل.',
    'القليل من الماء بيكفي النبتة الصغيرة في أول أسبوع بس.',
    'هو بايع العربية القديمة واشترى واحدة جديدة الشهر اللي فات.'
  ];
  for (const text of harmless) {
    it(`no insult in: ${text.slice(0, 24)}…`, () => {
      expect(analyzeProfanity(text).map((f) => f.code)).toEqual([]);
    });
  }

  it('still catches the insult when the same word is aimed at someone', () => {
    expect(analyzeProfanity('يا كلب ما تسمعش الكلام').map((f) => f.code)).toContain('profanity.word');
  });

  it('catches an inflected form of a listed insult', () => {
    // «فاشلة» was missed because the list has «فاشل».
    expect(analyzeProfanity('المحاولة دي فاشلة وخلاص، لازم نغيّر الطريقة كلها.').map((f) => f.code)).toContain('profanity.insult');
  });

  it('keeps a listed word that is an insult everywhere', () => {
    expect(analyzeProfanity('الرد ده حقير ومينفعش يتكرر.').map((f) => f.code)).toContain('profanity.insult');
  });
});

describe('pii: a plain 10-digit number is not a mobile', () => {
  it('ignores an order number', () => {
    expect(findPii('رقم أمر الشراء 1234567890 اتسجل في النظام.').map((h) => h.type)).toEqual([]);
  });

  it('still finds a local mobile', () => {
    expect(findPii('كلمني على 01012345678 لما توصل.').map((h) => h.type)).toEqual(['phone']);
  });

  it('still finds a mobile with a country code', () => {
    expect(findPii('رقمي +201012345678 وممكن تراسلني عليه.').map((h) => h.type)).toEqual(['phone']);
  });
});

describe('script: a conjunction glued to a Latin word is not a keyboard error', () => {
  it('does not flag «وnumpy»', () => {
    const { findings } = analyzeScript('استخدمنا مكتبة pandas وnumpy في تحليل الداتا وطلعنا النتايج.');
    expect(findings.map((f) => f.code)).not.toContain('script.mixed_latin');
  });

  it('still flags a Latin letter inside an Arabic word', () => {
    const { findings } = analyzeScript('الملف جاهز للتحميl الآن ونحتاج مراجعة سريعة.');
    expect(findings.map((f) => f.code)).toContain('script.mixed_latin');
  });
});
