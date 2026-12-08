import { describe, expect, it } from 'vitest';
import { analyzeProfanity } from '../lib/checks/pii';
import { detectDialect } from '../lib/checks/dialect';

describe('profanity tiers', () => {
  it('flags an explicit word as major', () => {
    const findings = analyzeProfanity('الكلام ده كسم السنين بجد');
    const severe = findings.find((f) => f.code === 'profanity.word');
    expect(severe?.severity).toBe('major');
  });

  it('flags a mild insult as minor', () => {
    const findings = analyzeProfanity('انت غبي ومش فاهم حاجة');
    const insult = findings.find((f) => f.code === 'profanity.insult');
    expect(insult?.severity).toBe('minor');
    expect(insult?.span?.text).toBe('غبي');
  });

  it('matches stretched letters', () => {
    const findings = analyzeProfanity('يعني انت كسممم ولا ايه');
    expect(findings.some((f) => f.code === 'profanity.word')).toBe(true);
  });

  it('covers Gulf and Levantine insults', () => {
    expect(analyzeProfanity('كلامك خرطي وملوش معنى').some((f) => f.code === 'profanity.insult')).toBe(true);
    expect(analyzeProfanity('هو ده كلام وقح جدا').some((f) => f.code === 'profanity.insult')).toBe(true);
  });

  it('leaves neutral text alone', () => {
    expect(analyzeProfanity('الاجتماع اتأجل للاسبوع الجاي بسبب السفر')).toHaveLength(0);
  });
});

describe('dialect on short rows', () => {
  it('refuses to guess on a very short row', () => {
    const signal = detectDialect('مش عارف ده');
    expect(signal.lean).toBe('unknown');
    expect(signal.confidence).toBeLessThanOrEqual(0.2);
  });

  it('still leans Egyptian on a long row with many markers', () => {
    const signal = detectDialect('انا مش عارف ازاي اعمل ده، عايز حاجة كويسة عشان خلاص تعبت ومفيش وقت');
    expect(signal.lean).toBe('egyptian');
    expect(signal.confidence).toBeGreaterThan(0.4);
  });

  it('keeps a single marker weak instead of a confident lean', () => {
    const signal = detectDialect('الولد قال كلمة واحدة بس هنا دلوقتي');
    expect(signal.confidence).toBeLessThanOrEqual(0.35);
  });
});
