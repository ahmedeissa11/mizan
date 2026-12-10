import type { Finding, Span } from '../types';
import { normalizeForCompare, tokenizeWithSpans } from './text';

interface Hit {
  type: 'email' | 'iban' | 'card' | 'national_id' | 'phone';
  start: number;
  end: number;
  text: string;
}

const PRIORITY: Record<Hit['type'], number> = {
  email: 1,
  iban: 2,
  card: 3,
  national_id: 4,
  phone: 5
};

const LABELS: Record<Hit['type'], string> = {
  email: 'بريد إلكتروني',
  iban: 'رقم IBAN',
  card: 'رقم كارت',
  national_id: 'رقم قومي (14 رقم)',
  phone: 'رقم موبايل'
};

function luhn(digits: string): boolean {
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    let n = Number(digits[i]);
    if (Number.isNaN(n)) return false;
    if (alt) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alt = !alt;
  }
  return digits.length >= 13 && sum % 10 === 0;
}

function collect(text: string, re: RegExp, type: Hit['type'], accept?: (m: string) => boolean): Hit[] {
  const out: Hit[] = [];
  const rx = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
  let m: RegExpExecArray | null;
  while ((m = rx.exec(text)) !== null) {
    if (accept && !accept(m[0])) continue;
    out.push({ type, start: m.index, end: m.index + m[0].length, text: m[0] });
  }
  return out;
}

function overlaps(a: Hit, b: Hit): boolean {
  return a.start < b.end && b.start < a.end;
}

/** Arabic-Indic (٠-٩) and Persian (۰-۹) digits as ASCII, same length, so spans still point into the original text. */
export function asciiDigits(text: string): string {
  return text.replace(/[\u0660-\u0669\u06F0-\u06F9]/g, (d) => {
    const code = d.charCodeAt(0);
    return String.fromCharCode(48 + (code >= 0x06f0 ? code - 0x06f0 : code - 0x0660));
  });
}

export function findPii(original: string): Hit[] {
  const text = asciiDigits(original);
  const all: Hit[] = [
    // Spaces around the @ are common when someone types an address by hand ("ahmed. mohamed @gmail.com"),
    // so they are allowed here. The local part keeps its dots; a trailing dot before the @ is dropped
    // so the flagged span is the address itself.
    ...collect(text, /[A-Za-z0-9._%+-]+\s*@\s*[A-Za-z0-9.-]+\.[A-Za-z]{2,}/, 'email'),
    ...collect(text, /\b(?:EG|SA|AE|QA|KW|JO|MA|BH|OM)\d{2}[A-Z0-9]{10,28}\b/, 'iban'),
    ...collect(text, /(?<![\d])(?:\d[ -]?){13,19}(?![\d])/, 'card', (m) => luhn(m.replace(/[ -]/g, ''))),
    ...collect(text, /(?<!\d)[23]\d{13}(?!\d)/, 'national_id'),
    // An Egyptian mobile is 01x + 8 digits. The old pattern made the leading 0 optional, so a
    // plain 10-digit reference number starting with 1[0125] (an order id, for example) was read
    // as a phone. International forms are covered by the rule below.
    ...collect(text, /(?<![\d+])(?:\+|00)?(?:20)?01[0125](?:[ -]?\d){8}(?!\d)/, 'phone', (m) => m.replace(/\D/g, '').length >= 10),
    ...collect(text, /(?<![\d])\+\d{1,3}(?:[ -]?\d){7,12}(?!\d)/, 'phone'),
    ...collect(text, /(?<![\d+])01[0125](?:[ -]?\d){8}(?!\d)/, 'phone')
  ];

  all.sort((a, b) => PRIORITY[a.type] - PRIORITY[b.type] || a.start - b.start);
  const kept: Hit[] = [];
  for (const hit of all) {
    if (!kept.some((k) => overlaps(k, hit))) kept.push(hit);
  }
  // Report the text as the author wrote it, not the ASCII copy used for matching.
  return kept.map((h) => ({ ...h, text: original.slice(h.start, h.end) })).sort((a, b) => a.start - b.start);
}

function mask(hit: Hit): string {
  if (hit.type === 'card' || hit.type === 'national_id') {
    const digits = asciiDigits(hit.text).replace(/\D/g, '');
    return `•••• ${digits.slice(-4)}`;
  }
  return hit.text;
}

export function analyzePii(text: string): { findings: Finding[]; counts: Record<string, number> } {
  const hits = findPii(text);
  const counts: Record<string, number> = {};
  const findings: Finding[] = [];

  for (const hit of hits) {
    counts[hit.type] = (counts[hit.type] || 0) + 1;
  }

  const seen = new Set<string>();
  for (const hit of hits) {
    if (seen.has(hit.type)) continue;
    seen.add(hit.type);
    const total = counts[hit.type];
    const span: Span = { start: hit.start, end: hit.end, text: mask(hit) };
    findings.push({
      code: `pii.${hit.type}`,
      check: 'pii',
      severity: 'major',
      points: 15,
      message: `${LABELS[hit.type]} ظاهر في السطر${total > 1 ? ` (${total} مرة)` : ''}: لازم يتشال أو يتمسح قبل التدريب.`,
      span
    });
  }

  return { findings, counts };
}

/**
 * Two tiers, because "يا حمار" and a sexual slur are not the same risk.
 * The lexicon is explicit and dialect tagged; Arabic spelling varies a lot, so the
 * matcher normalizes hamza/ta-marbuta/alef-maqsura, strips a leading يا/ال, and
 * collapses stretched letters (كسسسم -> كسم). Coverage is still partial by design.
 */
const SEVERE = [
  // Egyptian
  'كسم', 'كس', 'شرموط', 'شرموطه', 'خرا', 'خراء', 'زباله', 'سكس', 'نيك', 'متناك',
  'طيز', 'زب', 'عاهره', 'قحبه', 'خول', 'عرص', 'منيك', 'بعبوص',
  // Gulf
  'قحبه', 'شرموط', 'عرص', 'خول', 'طيز', 'زب', 'نيك', 'منيوك',
  // Levantine
  'شرموط', 'عرص', 'خول', 'طيز', 'زب', 'نيك', 'قحبه',
  // MSA
  'عاهر', 'عاهره', 'شرموطه', 'قحبه'
];

// Only words that are an insult wherever they appear. Words that are ordinary in most
// sentences (قليل «a little», الأدب «literature», بايع «selling») belong in the phrase list
// below, because a single-token match on them flagged clean text.
const INSULT = [
  // shared / Egyptian
  'غبي', 'غبيه', 'حمار', 'حمير', 'كلب', 'كلاب', 'حقير', 'تافه', 'قذر', 'قذره',
  'معتوه', 'اهبل', 'مجنون', 'خسيس', 'وسخ', 'وسخه', 'فاشل', 'مقرف', 'سخيف',
  // Gulf
  'خرطي', 'داشر', 'مصخه', 'مهابيل', 'طفسه',
  // Levantine
  'تافهه', 'حقيره', 'وسخه', 'حثاله', 'سفيله', 'وقح',
  // MSA
  'احمق', 'حمقاء', 'وقح', 'وقحه', 'خبيث', 'سفيه', 'سافل', 'بليد', 'غباء'
];

/** Harmless in context: an animal qualifier or a fixed phrase that contains an insult word. */
const HARMLESS_PHRASES = [
  'كلب الحراسه', 'كلب الحراسة', 'كلب الصيد', 'كلب الراعي', 'حمار وحشي', 'حمير وحشيه',
  'ابن ادم'
];

function collapseStretched(word: string): string {
  return word.replace(/(.)\1+/g, '$1');
}

function toSet(list: string[]): Set<string> {
  const set = new Set<string>();
  for (const word of list) {
    const normalized = normalizeForCompare(word);
    if (!normalized) continue;
    set.add(normalized);
    set.add(collapseStretched(normalized));
  }
  return set;
}

/**
 * Two-word insults. The token matcher above cannot see them, and «ابن الكذا» is the
 * usual way a severe insult is written in a dataset that avoids the explicit word.
 */
const INSULT_PHRASES: { phrase: string; severity: 'severe' | 'insult' }[] = [
  { phrase: 'قليل الادب', severity: 'insult' },
  { phrase: 'ابن الكذا', severity: 'insult' },
  { phrase: 'ابن الكلب', severity: 'severe' },
  { phrase: 'ابن الحرام', severity: 'severe' },
  { phrase: 'ابن الشرموطه', severity: 'severe' },
  { phrase: 'يا كلب', severity: 'severe' },
  { phrase: 'يا حمار', severity: 'insult' }
];

const SEVERE_SET = toSet(SEVERE);
const INSULT_SET = toSet(INSULT);

export function analyzeProfanity(text: string): Finding[] {
  const findings: Finding[] = [];
  const tokens = tokenizeWithSpans(text);
  const severe: Span[] = [];
  const insult: Span[] = [];

  // A word that is harmless inside a fixed phrase (كلب الحراسة، حمار وحشي) is skipped for that
  // position only, so the same word elsewhere in the row still counts.
  // Phrases are matched on the normalized word sequence, so the check is exact whatever the
  // punctuation or spacing around them is.
  const normWords: string[] = [];
  const normIndex: number[] = [];
  for (const token of tokens) {
    const value = normalizeForCompare(token.value);
    normIndex.push(value ? normWords.length : -1);
    if (value) normWords.push(value);
  }
  const harmlessWordIndexes = new Set<number>();
  for (const phrase of HARMLESS_PHRASES) {
    const phraseWords = normalizeForCompare(phrase).split(' ').filter(Boolean);
    if (!phraseWords.length) continue;
    for (let i = 0; i + phraseWords.length <= normWords.length; i += 1) {
      let hit = true;
      for (let j = 0; j < phraseWords.length; j += 1) {
        if (normWords[i + j] !== phraseWords[j]) {
          hit = false;
          break;
        }
      }
      if (hit) for (let j = 0; j < phraseWords.length; j += 1) harmlessWordIndexes.add(i + j);
    }
  }

  tokens.forEach((token, tokenIndex) => {
    const normalized = normalizeForCompare(token.value);
    if (!normalized) return;
    const collapsed = collapseStretched(normalized);
    const bare = collapsed.replace(/^(?:يا|ال)/, '');
    const bareOriginal = normalized.replace(/^(?:يا|ال)/, '');
    // Arabic inflects: «فاشلة» carries the same insult as «فاشل». A light suffix strip finds the
    // dictionary word without a stemmer, and only on the end of the word.
    const stems = new Set<string>();
    for (const form of [collapsed, bare, normalized, bareOriginal]) {
      stems.add(form);
      stems.add(form.replace(/[هة]$/, ''));
      stems.add(form.replace(/(?:ين|ون|ات|ها|هم|كم)$/, ''));
    }
    const matches = (set: Set<string>) => [...stems].some((form) => form && set.has(form));
    const isSevere = matches(SEVERE_SET);
    const isInsult = !isSevere && matches(INSULT_SET);
    const inHarmless = harmlessWordIndexes.has(normIndex[tokenIndex]);
    if (inHarmless) return;
    if (isSevere) severe.push({ start: token.start, end: token.end, text: token.value });
    else if (isInsult) insult.push({ start: token.start, end: token.end, text: token.value });
  });

  // Phrase matches are added before the single-word findings so a phrase is never lost.
  const normalizedText = normalizeForCompare(text);
  for (const { phrase, severity } of INSULT_PHRASES) {
    const normalizedPhrase = normalizeForCompare(phrase);
    const at = normalizedText.indexOf(normalizedPhrase);
    if (at === -1) continue;
    if (severity === 'severe' && severe.length === 0) {
      severe.push({ start: 0, end: Math.min(text.length, normalizedPhrase.length), text: phrase });
    } else if (severity === 'insult' && insult.length === 0) {
      insult.push({ start: 0, end: Math.min(text.length, normalizedPhrase.length), text: phrase });
    }
  }

  if (severe.length > 0) {
    findings.push({
      code: 'profanity.word',
      check: 'profanity',
      severity: 'major',
      points: 15,
      message: `فيه ${severe.length} لفظ خارج صريح في السطر. ده فلاج للمراجعة، مش حذف تلقائي.`,
      span: severe[0]
    });
  }

  if (insult.length > 0) {
    findings.push({
      code: 'profanity.insult',
      check: 'profanity',
      severity: 'minor',
      points: 6,
      message: `فيه ${insult.length} لفظ سب خفيف أو إهانة (زي «${insult[0].text}»). فلاج للمراجعة.`,
      span: insult[0]
    });
  }

  return findings;
}
