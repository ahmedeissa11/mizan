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

import { analyzeBatch } from '../lib/checks';

describe('shape.length_outlier fires only when the batch is comparable in length', () => {
  const subjects = ['الفريق', 'المدير', 'العميل', 'المحاسب', 'المهندس', 'الموظف', 'الزميل',
    'المراجع', 'المشرف', 'المسؤول', 'الوكيل', 'الشريك', 'المدرب', 'الباحث', 'المحلل',
    'المساعد', 'المستشار', 'المبرمج', 'المصور'];
  const verbs = ['راجع', 'ناقش', 'كتب', 'قرأ', 'صحح', 'أرسل', 'سلم', 'أنهى', 'بدأ', 'رتب',
    'جمع', 'قارن', 'فحص', 'سجل', 'لخص', 'شرح', 'قدم', 'طلب', 'تابع'];
  const normal = subjects.map((subject, i) => ({
    text: `${subject} ${verbs[i]} التقرير الشهري مع الفريق كله قبل نهاية الأسبوع الحالي.`
  }));
  const longParagraph =
    'كتبنا ملخصًا طويلًا عن كل ما تم الاتفاق عليه في الاجتماع الأخير، بداية من الخطة التي عرضها ' +
    'الفريق، ومرورًا بالملاحظات التي أبداها العميل على النسخة الأولى من التقرير، وانتهاءً بالمواعيد ' +
    'التي حددناها للتسليم القادم، ثم أضفنا جدولًا صغيرًا يوضح المسؤول عن كل مهمة والوقت المتوقع ' +
    'لإنجازها، وكتبنا في النهاية توصية واضحة بضرورة مراجعة الأرقام مرة أخرى قبل الاعتماد النهائي.';

  it('flags a real outlier inside a homogeneous batch', () => {
    const result = analyzeBatch([...normal, { text: longParagraph }], 'text', 'homogeneous.csv');
    const flagged = result.rows.filter((row) => row.findings.some((f) => f.code === 'shape.length_outlier'));
    expect(flagged.map((row) => row.index)).toEqual([normal.length]);
  });

  it('does not flag a long paragraph among one-word rows', () => {
    const mixed = ['كتاب', 'قلم', 'ورقة', 'مكتب', 'باب', 'شباك', 'كرسي', 'طاولة', 'مسطرة', 'منبه']
      .map((text) => ({ text }));
    const result = analyzeBatch([...mixed, { text: longParagraph }], 'text', 'mixed.csv');
    expect(result.rows.every((row) => !row.findings.some((f) => f.code === 'shape.length_outlier'))).toBe(true);
  });

  it('never fails a row on its own', () => {
    const result = analyzeBatch([...normal, { text: longParagraph }], 'text', 'homogeneous.csv');
    const outlier = result.rows[normal.length];
    const flag = outlier.findings.find((f) => f.code === 'shape.length_outlier');
    expect(flag?.points).toBe(6);
    expect(flag?.severity).toBe('minor');
    expect(outlier.verdict).not.toBe('fail');
  });
});

import { egyptianMorphologyHits } from '../lib/checks/dialect';

describe('dialect by morphology, not only by words', () => {
  it('sees the اتـ passive and the بـ present prefix', () => {
    expect(egyptianMorphologyHits('الملف اتفتح واتراجع امبارح.')).toBeGreaterThan(0);
    expect(egyptianMorphologyHits('القرار اتأجل للاجتماع الجاي.')).toBeGreaterThan(0);
    expect(egyptianMorphologyHits('بنستخدم Docker في التشغيل وبنحفظ الـ logs.')).toBeGreaterThan(0);
  });

  it('does not read a prepositional بـ + noun as an Egyptian verb', () => {
    // These came back egyptian when the بـ rule was written loosely.
    expect(detectDialect('يُنصح بمراجعة العقد مع محامٍ قبل التوقيع على أي بند إضافي.').lean).toBe('msa');
    expect(detectDialect('تم تحديث دليل الاستخدام بإضافة أمثلة جديدة لكل فحص من فحوصات الجودة.').lean).toBe('msa');
    expect(detectDialect('أعلنت الشركة بخصوص المشروع الجديد أنها ستعقد اجتماعا بمشاركة جميع الأطراف.').lean).toBe('msa');
    expect(detectDialect('إن إتمام المشروع في الوقت المحدد يتطلب تنسيقًا دقيقًا بين جميع الأطراف.').lean).toBe('msa');
  });

  it('does not count a preposition, an ordinary noun, or an MSA word that looks the same', () => {
    expect(egyptianMorphologyHits('رجعنا بالبيت بعد بعض المشاكل في البنك.')).toBe(0);
    expect(egyptianMorphologyHits('وقع اتحاد بين الشركتين واتفاق على اتصال دائم واجتماع شهري.')).toBe(0);
    // بـ is left alone on purpose: these are not Egyptian verbs.
    expect(egyptianMorphologyHits('الفرع بعيد بسبب الزحمة بشكل ملحوظ.')).toBe(0);
  });

  it('turns a clear Egyptian sentence into egyptian instead of msa', () => {
    // This exact shape came back msa in the baseline.
    expect(detectDialect('الفريق اتفق على تأجيل قرار الشراء لحد ما تخلص مراجعة الميزانية الجديدة.').lean).toBe('egyptian');
    expect(detectDialect('الملف اتراجع والبيانات اتظبطت والتقرير اتبعت للعميل في نفس اليوم.').lean).toBe('egyptian');
  });

  it('leaves a formal sentence formal', () => {
    expect(detectDialect('تم رفض الطلب بسبب نقص المستندات المطلوبة في الملف المرفوع.').lean).toBe('msa');
    expect(detectDialect('إن إتمام المشروع في الوقت المحدد يتطلب تنسيقًا دقيقًا بين جميع الأطراف.').lean).toBe('msa');
  });
});
