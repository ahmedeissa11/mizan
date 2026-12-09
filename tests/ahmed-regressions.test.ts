import { describe, expect, it } from 'vitest';
import { analyzeBatch } from '../lib/checks';
import { analyzeRepetition, findNearDuplicates } from '../lib/checks/repetition';
import { findEntities } from '../lib/checks/entities';
import { EXPORT_COLUMNS, selectExportRows, toExportRecord } from '../lib/exportRows';
import { toCsv } from '../lib/csv';

// The cases Ahmed reported from his own file, kept as regressions.
const REPEATED = 'التفاصيل دي بتتكرر من غير داعي في الكلام';

describe('repetition catches what the reviewer saw', () => {
  it('flags a phrase repeated twice inside one line', () => {
    const { findings } = analyzeRepetition(`${REPEATED} ${REPEATED}`);
    expect(findings.map((f) => f.code)).toContain('repetition.ngram');
  });

  it('flags a long phrase repeated inside other words', () => {
    const text = `${REPEATED} وده مثال تاني على الكلام ${REPEATED} وكمان ${REPEATED} وبعدين ${REPEATED} وفي الآخر ${REPEATED}`;
    const { findings } = analyzeRepetition(text);
    expect(findings.map((f) => f.code)).toContain('repetition.ngram');
  });

  it('leaves natural text alone', () => {
    const natural =
      'النهاردة نزلت السوق الصبح وجبت طماطم وخيار وبطاطس والأسعار كانت أرخص من الأسبوع اللي فات. ' +
      'بعد كده رجعت البيت وطبخت والفريق كلمني عشان نأجل الاجتماع لبكرة الساعة عشرة.';
    const { findings } = analyzeRepetition(natural);
    expect(findings.map((f) => f.code)).not.toContain('repetition.ngram');
  });

  it('flags the reordered pair as a near duplicate', () => {
    const hits = findNearDuplicates([
      'الشغل خلص والنتيجة طلعت حلوة ومفيش أي مشاكل',
      'النتيجة طلعت حلوة والشغل خلص ومفيش أي مشاكل'
    ]);
    expect(hits.get(1)?.of).toBe(0);
  });

  it('does not call two different sentences near duplicates', () => {
    const hits = findNearDuplicates([
      'الاجتماع اتأجل لبكرة الساعة عشرة الصبح في نفس المكان',
      'المشروع خلص في الوقت المحدد والفريق عمل شغل ممتاز'
    ]);
    expect(hits.size).toBe(0);
  });
});

describe('export keeps every stored row', () => {
  const rows = [
    { text: 'النهاردة الجو حلو والدنيا جميلة في القاهرة والولاد بيلعبوا', excluded: false },
    { text: 'أوك', excluded: false },
    { text: 'سطر فيه فاصلة, وبعده كلام كتير عشان الفحص', excluded: false },
    { text: 'سطر فيه سطر جديد\nوبعده كلام كتير عشان الفحص', excluded: false },
    { text: 'سطر لسه ما اتفحصش خالص', excluded: false, pending: true },
    { text: 'سطر مستبعد', excluded: true }
  ];

  it('writes one CSV line per stored row, minus the excluded ones', () => {
    const result = analyzeBatch(rows.map((row) => ({ text: row.text })), 'text', 'ahmed.csv');
    const withFlags = result.rows.map((row, index) => ({
      ...row,
      excluded: Boolean(rows[index].excluded),
      verdict: (rows[index].pending ? 'pending' : row.verdict) as typeof row.verdict
    }));
    const selected = selectExportRows(withFlags, { scope: 'all' });
    expect(selected).toHaveLength(5);
    const csv = toCsv(selected.map(toExportRecord), EXPORT_COLUMNS);
    expect(csv.split('\r\n')).toHaveLength(6);
    expect(csv).toContain('أوك');
    expect(csv).toContain('سطر لسه ما اتفحصش خالص');
  });
});

describe('a bare name is a hint, not a deduction', () => {
  it('normalizes tatweel and diacritics before matching', () => {
    const withTatweel = findEntities('محمـد قال إن المشروع خلص خلاص والنتيجة كويسة');
    const withDiacritics = findEntities('مُحَمَّدٌ راجَع الملف كله ولقى مشاكل بسيطة');
    expect(withTatweel.some((hit) => hit.type === 'person_name')).toBe(true);
    expect(withDiacritics.some((hit) => hit.type === 'person_name')).toBe(true);
  });

  it('keeps the finding visible but costs no points', () => {
    const result = analyzeBatch(
      [{ text: 'محمـد قال إن المشروع خلص خلاص والنتيجة كويسة جدا والفريق شكر بعضه' }],
      'text',
      'names.csv'
    );
    const finding = result.rows[0].findings.find((f) => f.code === 'pii.person_name');
    expect(finding).toBeDefined();
    expect(finding?.points).toBe(0);
    expect(result.rows[0].verdict).toBe('pass');
    // A hint that costs nothing must not deduct: the score stays 100.
    expect(result.rows[0].score).toBe(100);
  });
});

describe('a plain text file keeps a comma inside the sentence', () => {
  it('parses one row per line and does not split on commas', async () => {
    const { extractTextsFromLines } = await import('../lib/csv');
    const out = extractTextsFromLines('النهاردة الجو حلو, والدنيا جميلة في القاهرة\nأوك\n');
    expect(out.texts).toEqual(['النهاردة الجو حلو, والدنيا جميلة في القاهرة', 'أوك']);
    expect(out.problem).toBeNull();
  });
});

describe('cases from the 50-row answer key', () => {
  it('T020: a duplicated sentence with no punctuation is caught', () => {
    const sentence = 'الشغل خلص والنتيجة طلعت حلوة ومفيش أي مشاكل';
    const { findings } = analyzeRepetition(`${sentence} ${sentence}`);
    expect(findings.map((f) => f.code)).toContain('repetition.ngram');
  });

  it('T041: «إيه» is the Egyptian word for what, not a person name', () => {
    const hits = findEntities('إيه رأيك في الشغل الجديد اللي عملناه الأسبوع اللي فات');
    expect(hits.some((hit) => hit.type === 'person_name')).toBe(false);
  });

  it('T001: a real given name is a zero-point hint, not a rejection', () => {
    const result = analyzeBatch(
      [{ text: 'مريم قالت إن المشروع خلص خلاص والنتيجة كويسة جدا والفريق شكر بعضه على الشغل' }],
      'text',
      'names.csv'
    );
    const finding = result.rows[0].findings.find((f) => f.code === 'pii.person_name');
    expect(finding).toBeDefined();
    expect(finding?.points).toBe(0);
    expect(result.rows[0].verdict).toBe('pass');
  });

  it('T046: a one-word row is a review item, not a pass and not a failure', () => {
    // Ahmed decided this on 9 Dec 2026: one word is not wrong, but it is not enough to
    // judge quality, dialect or meaning, so a human has to look at it. The score is
    // untouched (only the shape warning), and there is no extra penalty.
    const short = analyzeBatch([{ text: 'أوك' }], 'text', 'shape.csv');
    expect(short.rows[0].findings.map((f) => f.code)).toContain('shape.too_short');
    expect(short.rows[0].score).toBe(94);
    expect(short.rows[0].verdict).toBe('review');
  });
});

describe('the 50-row file: rows that got through', () => {
  it('T020: the same 4-word phrase at both ends of the line', () => {
    const { findings } = analyzeRepetition('بدأ الاجتماع في الصباح، ثم ناقش الفريق الخطة، وبعد ذلك بدأ الاجتماع في الصباح.');
    expect(findings.map((f) => f.code)).toContain('repetition.ngram');
  });

  it('T028 and T029: one different word in a short line is still a near duplicate', () => {
    const hits = findNearDuplicates([
      'تعمل الشركة على تحسين تجربة المستخدم في تطبيقها الجديد.',
      'تعمل الشركة على تحسين تجربة المستخدم في التطبيق الجديد.'
    ]);
    expect(hits.get(1)?.of).toBe(0);
  });

  it('T038: a two-word insult is caught', () => {
    const result = analyzeBatch(
      [{ text: 'يا ابن الكذا، هذا سطر تجريبي لاختبار قاموس الألفاظ غير اللائقة.' }],
      'text',
      'prof.csv'
    );
    expect(result.rows[0].findings.map((f) => f.code)).toContain('profanity.insult');
  });

  it('T042: a Gulf line is not called MSA', () => {
    const result = analyzeBatch(
      [{ text: 'شلونك يا خوي؟ اليوم بنراجع البيانات ونرتب الملفات قبل التسليم.' }],
      'text',
      'gulf.csv'
    );
    expect(result.rows[0].metrics.dialect.lean).toBe('gulf');
  });

  it('T043 and T041 keep their dialect lean', () => {
    const lev = analyzeBatch([{ text: 'كيفك يا زلمة؟ خلينا نراجع النتائج ونحكي عن الخطوة القادمة.' }], 'text', 'l.csv');
    const egy = analyzeBatch([{ text: 'إزيك يا صاحبي؟ عامل إيه النهارده؟ خلينا نبدأ الشغل بدري.' }], 'text', 'e.csv');
    expect(lev.rows[0].metrics.dialect.lean).toBe('levantine');
    expect(egy.rows[0].metrics.dialect.lean).toBe('egyptian');
  });
});
