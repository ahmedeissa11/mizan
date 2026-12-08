import { describe, expect, it } from 'vitest';
import { analyzeScript, normalizeForCompare, tokenizeWithSpans } from '../lib/checks/text';
import { analyzeLanguage, detectDialect } from '../lib/checks/dialect';
import { analyzeRepetition, findNearDuplicates } from '../lib/checks/repetition';
import { analyzePii, analyzeProfanity, findPii } from '../lib/checks/pii';
import { extractTextsFromCsv, extractTextsFromJsonl, parseCsv, toCsv } from '../lib/csv';
import { analyzeBatch } from '../lib/checks';
import { scoreRow, summarize } from '../lib/checks/score';

const clean = 'النهارده نزلت السوق الصبح وجبت طماطم وخيار وبطاطس.';

describe('script checks', () => {
  it('flags latin letters inside an Arabic word', () => {
    const result = analyzeScript('الموقع بيتحملش بسرعةE والكاش مش شغال');
    const codes = result.findings.map((f) => f.code);
    expect(codes).toContain('script.mixed_latin');
    expect(result.metrics.mixedScriptTokens).toBe(1);
  });

  it('flags invisible characters', () => {
    const result = analyzeScript('الطلب اتأخر تاني\u200E والفرع مش بيرد\u200B خالص');
    expect(result.metrics.invisible).toBe(2);
    expect(result.findings.some((f) => f.code === 'script.invisible_chars')).toBe(true);
  });

  it('flags broken encoding as critical', () => {
    const result = analyzeScript('كلام مكسور \uFFFD هنا');
    const finding = result.findings.find((f) => f.code === 'script.broken_encoding');
    expect(finding?.severity).toBe('critical');
  });

  it('flags heavy tatweel but not a single one', () => {
    expect(analyzeScript('أنا' + 'ـ'.repeat(80) + ' هنا').findings.some((f) => f.code === 'script.tatweel')).toBe(true);
    expect(analyzeScript('كتاب ـ مهم').findings.some((f) => f.code === 'script.tatweel')).toBe(false);
  });

  it('flags cyrillic homoglyphs inside an Arabic word', () => {
    const result = analyzeScript('وظаيف جديدة');
    expect(result.findings.some((f) => f.code === 'script.homoglyph' && f.severity === 'critical')).toBe(true);
  });

  it('keeps a clean row clean', () => {
    expect(analyzeScript(clean).findings).toHaveLength(0);
  });

  it('normalizes hamza, alef maqsura and diacritics for comparison', () => {
    expect(normalizeForCompare('أَنَا فِي الْبَيْت')).toBe(normalizeForCompare('انا في البيت'));
  });

  it('tokenizes with character offsets', () => {
    const tokens = tokenizeWithSpans('كلمة تانية');
    expect(tokens).toHaveLength(2);
    expect(tokens[1].start).toBe(5);
  });
});

describe('language and dialect', () => {
  it('detects a non Arabic row', () => {
    const script = analyzeScript('This is an English sentence only.');
    const findings = analyzeLanguage('This is an English sentence only.', script.metrics.arabicRatio, script.metrics.letters);
    expect(findings.some((f) => f.code === 'language.not_arabic')).toBe(true);
  });

  it('leans Egyptian on Egyptian markers', () => {
    const signal = detectDialect('انا مش عارف ازاي اعمل ده، عايز حاجة كويسة عشان خلاص تعبت');
    expect(signal.lean).toBe('egyptian');
    expect(signal.confidence).toBeGreaterThan(0.4);
  });

  it('leans Gulf on Gulf markers', () => {
    const signal = detectDialect('وش رايك الحين نروح، ابي اعرف شلون الوضع وابشر');
    expect(signal.lean).toBe('gulf');
  });

  it('leans MSA on formal text', () => {
    const signal = detectDialect('يجب أن يكون العمل الذي نقوم به دقيقا حيث إن هذا الأمر ليس سهلا');
    expect(signal.lean).toBe('msa');
  });

  it('returns unknown when there is no signal', () => {
    expect(detectDialect('بيت').lean).toBe('unknown');
  });
});

describe('repetition and duplication', () => {
  it('flags copy paste padding', () => {
    const text = 'الاجتماع اتأجل للاسبوع الجاي. الاجتماع اتأجل للاسبوع الجاي. الاجتماع اتأجل للاسبوع الجاي.';
    expect(analyzeRepetition(text).findings.some((f) => f.code === 'repetition.padding')).toBe(true);
  });

  it('flags a repeated phrase inside one row', () => {
    const text = 'لازم نراجع التقرير قبل الاجتماع لازم نراجع التقرير قبل الاجتماع لازم نراجع التقرير قبل الاجتماع كويس';
    expect(analyzeRepetition(text).findings.some((f) => f.code === 'repetition.ngram')).toBe(true);
  });

  it('finds near duplicate rows', () => {
    const a = 'النهارده نزلت السوق الصبح وجبت طماطم وخيار وبطاطس والاسعار كانت ارخص';
    const b = 'النهارده نزلت السوق الصبح وجبت طماطم وخيار وبطاطس والاسعار كانت ارخص شوية';
    const hits = findNearDuplicates([a, b]);
    expect(hits.get(1)?.of).toBe(0);
    expect(hits.get(1)?.score).toBeGreaterThan(0.8);
  });

  it('does not merge unrelated rows', () => {
    const hits = findNearDuplicates([clean, 'الامتحان النهائي يوم الخميس في القاعة الكبيرة واللجنة وزعت الجداول']);
    expect(hits.size).toBe(0);
  });
});

describe('pii and profanity', () => {
  it('finds email, egyptian phone and national id', () => {
    const hits = findPii('ابعت على ahmed.test@example.com او كلم 01012345678 والرقم القومي 29801011234567');
    const types = hits.map((h) => h.type).sort();
    expect(types).toEqual(['email', 'national_id', 'phone']);
  });

  it('accepts a valid card by luhn and rejects an invalid one', () => {
    expect(findPii('الكارت 4111111111111111').some((h) => h.type === 'card')).toBe(true);
    expect(findPii('الرقم 4111111111111112').some((h) => h.type === 'card')).toBe(false);
  });

  it('masks national id in the finding span', () => {
    const { findings } = analyzePii('الرقم القومي 29801011234567');
    expect(findings[0].span?.text).toBe('•••• 4567');
  });

  it('flags profanity as a finding, not a deletion', () => {
    const findings = analyzeProfanity('الموضوع ده زبالة ومش هكمل');
    expect(findings[0].code).toBe('profanity.word');
    expect(findings[0].span?.text).toBe('زبالة');
  });

  it('leaves clean text alone', () => {
    expect(analyzePii(clean).findings).toHaveLength(0);
    expect(analyzeProfanity(clean)).toHaveLength(0);
  });
});

describe('csv and jsonl parsing', () => {
  it('parses quoted csv fields', () => {
    const rows = parseCsv('text,label\n"سطر, فيه فاصلة",ok\nسطر تاني,bad\n');
    expect(rows).toHaveLength(3);
    expect(rows[1][0]).toBe('سطر, فيه فاصلة');
  });

  it('detects the text column', () => {
    const result = extractTextsFromCsv('id,transcript\n1,"كلام عربي هنا"\n2,"كلام تاني"\n');
    expect(result.column).toBe('transcript');
    expect(result.texts).toHaveLength(2);
  });

  it('falls back to the first column when no header matches', () => {
    const result = extractTextsFromCsv('كلام عربي\nكلام تاني\n');
    expect(result.texts).toHaveLength(2);
  });

  it('reads jsonl objects and plain strings', () => {
    const result = extractTextsFromJsonl('{"text":"سطر"}\n{"text":"تاني"}\n"سطر تالت"\n');
    expect(result.texts).toEqual(['سطر', 'تاني', 'سطر تالت']);
  });

  it('escapes csv output', () => {
    const csv = toCsv([{ a: 'x,y', b: 'z' }], ['a', 'b']);
    expect(csv).toContain('"x,y"');
  });
});

describe('scoring and batch summary', () => {
  it('fails a row with a critical finding', () => {
    expect(scoreRow([{ code: 'x', check: 'script', severity: 'critical', points: 40, message: '' }]).verdict).toBe('fail');
  });

  it('passes a row with one minor finding', () => {
    const scored = scoreRow([{ code: 'x', check: 'shape', severity: 'minor', points: 6, message: '' }]);
    expect(scored.score).toBe(94);
    expect(scored.verdict).toBe('pass');
  });

  it('summarizes a batch with reasons and samples', () => {
    const batch = analyzeBatch(
      [
        { text: clean },
        { text: 'الموقع بيتحملش بسرعةE والكاش مش شغال من امبارح' },
        { text: 'تمام' }
      ],
      'text',
      'test.csv'
    );
    expect(batch.summary.total).toBe(3);
    expect(batch.summary.passRate).toBeGreaterThan(0);
    expect(batch.summary.topReasons[0].count).toBeGreaterThan(0);
    expect(batch.rows[1].verdict).toBe('fail');
    const resummarized = summarize(batch.rows, 'text');
    expect(resummarized.total).toBe(3);
  });
});
