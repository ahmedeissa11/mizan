import type { Finding, Span } from '../types';

export const INVISIBLE_RE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF\u00AD\u180E]/g;
export const DIACRITICS_RE = /[\u064B-\u0652\u0653-\u0655\u0670]/g;
export const TATWEEL_RE = /\u0640/g;
export const ARABIC_LETTER_RE = /[\u0621-\u063A\u0641-\u064A\u0671-\u06D3]/;
export const ARABIC_RANGE_RE = /[\u0600-\u06FF]/;
export const LATIN_RE = /[A-Za-z]/;
export const CYRILLIC_RE = /[\u0400-\u04FF]/;
export const GREEK_RE = /[\u0370-\u03FF]/;
export const REPLACEMENT_RE = /\uFFFD/g;

const INVISIBLE_NAMES: Record<string, string> = {
  '\u200B': 'مسافة صفرية',
  '\u200C': 'ZWNJ',
  '\u200D': 'ZWJ',
  '\u200E': 'LRM',
  '\u200F': 'RLM',
  '\u202A': 'LRE',
  '\u202B': 'RLE',
  '\u202C': 'PDF',
  '\u202D': 'LRO',
  '\u202E': 'RLO',
  '\u2060': 'Word Joiner',
  '\uFEFF': 'BOM',
  '\u00AD': 'Soft Hyphen',
  '\u180E': 'Mongolian Vowel Separator'
};

export function countMatches(text: string, re: RegExp): number {
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
  const m = text.match(new RegExp(re.source, flags));
  return m ? m.length : 0;
}

export function stripMarks(text: string): string {
  return text.replace(DIACRITICS_RE, '').replace(TATWEEL_RE, '');
}

/** Normalization used for duplicate / repetition comparison only. Never shown to users. */
export function normalizeForCompare(text: string): string {
  return stripMarks(text)
    // Tatweel is decoration inside a word: «محمـد» is «محمد», so it must not hide a name
    // from the dictionary nor create a second spelling of the same one.
    .replace(/\u0640/g, '')
    .replace(INVISIBLE_RE, '')
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0629/g, '\u0647')
    .replace(/\u0624/g, '\u0648')
    .replace(/\u0626/g, '\u064A')
    .replace(/[\u064B-\u0652]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface Token {
  value: string;
  start: number;
  end: number;
}

export function tokenizeWithSpans(text: string): Token[] {
  const out: Token[] = [];
  const re = /\S+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out.push({ value: m[0], start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function spanAt(text: string, start: number, end: number): Span {
  return { start, end, text: text.slice(start, end) };
}

export function firstMatchSpan(text: string, re: RegExp): Span | undefined {
  const flags = re.flags.includes('g') ? re.flags : re.flags + 'g';
  const rx = new RegExp(re.source, flags);
  const m = rx.exec(text);
  return m ? spanAt(text, m.index, m.index + m[0].length) : undefined;
}

export interface ScriptAnalysis {
  findings: Finding[];
  metrics: {
    chars: number;
    letters: number;
    arabicLetters: number;
    arabicRatio: number;
    words: number;
    invisible: number;
    tatweel: number;
    diacritics: number;
    mixedScriptTokens: number;
    cyrillicOrGreek: number;
    replacementChars: number;
  };
}

export function analyzeScript(text: string): ScriptAnalysis {
  const findings: Finding[] = [];
  const chars = Array.from(text).length;
  const tokens = tokenizeWithSpans(text);

  let letters = 0;
  let arabicLetters = 0;
  let latinLetters = 0;
  let cyrillicOrGreek = 0;
  let mixedScriptTokens = 0;
  let firstMixed: Span | undefined;
  let firstHomoglyph: Span | undefined;

  for (const t of tokens) {
    // «وnumpy» is the conjunction glued to a Latin word, which is how Arabic-English technical
    // text is actually written. A one-letter Arabic prefix in front of a Latin word is not a
    // keyboard error, so the token is measured on what follows the prefix.
    const withoutPrefix = /^[وفبلك][A-Za-z]/.test(t.value) ? t.value.slice(1) : t.value;
    const hasArabic = ARABIC_LETTER_RE.test(withoutPrefix);
    const latin = (t.value.match(/[A-Za-z]/g) || []).length;
    const cyr = countMatches(t.value, CYRILLIC_RE) + countMatches(t.value, GREEK_RE);
    const arab = countMatches(t.value, ARABIC_LETTER_RE);
    letters += arab + latin + cyr;
    arabicLetters += arab;
    latinLetters += latin;
    cyrillicOrGreek += cyr;
    if (hasArabic && latin > 0) {
      mixedScriptTokens += 1;
      if (!firstMixed) firstMixed = spanAt(text, t.start, t.end);
    }
    if (hasArabic && cyr > 0) {
      if (!firstHomoglyph) firstHomoglyph = spanAt(text, t.start, t.end);
    }
  }

  const arabicRatio = letters > 0 ? arabicLetters / letters : 0;
  const invisible = countMatches(text, INVISIBLE_RE);
  const tatweel = countMatches(text, TATWEEL_RE);
  const diacritics = countMatches(text, DIACRITICS_RE);
  const replacementChars = countMatches(text, REPLACEMENT_RE);

  if (replacementChars > 0) {
    findings.push({
      code: 'script.broken_encoding',
      check: 'script',
      severity: 'critical',
      points: 40,
      message: `فيه ${replacementChars} حرف تالف (U+FFFD): النص اتقرأ بترميز غلط وضاع منه كلام.`,
      span: firstMatchSpan(text, REPLACEMENT_RE)
    });
  }

  if (invisible > 0) {
    const firstChar = (text.match(INVISIBLE_RE) || [''])[0];
    const name = INVISIBLE_NAMES[firstChar] || 'حرف غير مرئي';
    findings.push({
      code: 'script.invisible_chars',
      check: 'script',
      severity: 'major',
      points: 15,
      message: `فيه ${invisible} حرف غير مرئي (أولهم ${name}) بيبوّظ المطابقة والتوكنيزيشن.`,
      span: firstMatchSpan(text, INVISIBLE_RE)
    });
  }

  if (tatweel >= 2 && letters > 0 && tatweel / letters > 0.02) {
    findings.push({
      code: 'script.tatweel',
      check: 'script',
      severity: 'minor',
      points: 6,
      message: `التطويل (ـ) زايد: ${tatweel} مرة في ${letters} حرف، وده بيضخّم طول السطر من غير معنى.`,
      span: firstMatchSpan(text, TATWEEL_RE)
    });
  }

  if (diacritics > 0 && letters > 0 && diacritics / letters > 0.15) {
    findings.push({
      code: 'script.diacritics',
      check: 'script',
      severity: 'minor',
      points: 6,
      message: `التشكيل كثيف: ${diacritics} علامة على ${letters} حرف، وده نادر في داتا التدريب وبيشتت الموديل.`,
      span: firstMatchSpan(text, DIACRITICS_RE)
    });
  }

  if (mixedScriptTokens > 0) {
    findings.push({
      code: 'script.mixed_latin',
      check: 'script',
      severity: 'major',
      points: 15,
      message: `فيه ${mixedScriptTokens} كلمة عربية متخلّط فيها حروف لاتينية (غالبًا خطأ كتابة أو كيبورد).`,
      span: firstMixed
    });
  }

  if (cyrillicOrGreek > 0 && firstHomoglyph) {
    findings.push({
      code: 'script.homoglyph',
      check: 'script',
      severity: 'critical',
      points: 40,
      message: `فيه حروف كيريلية/يونانية جوّه كلمة عربية: دي أشباه حروف بتكسر البحث والمطابقة.`,
      span: firstHomoglyph
    });
  }

  return {
    findings,
    metrics: {
      chars,
      letters,
      arabicLetters,
      arabicRatio,
      words: tokens.length,
      invisible,
      tatweel,
      diacritics,
      mixedScriptTokens,
      cyrillicOrGreek,
      replacementChars
    }
  };
}
