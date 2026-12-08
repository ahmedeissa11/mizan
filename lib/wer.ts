/**
 * Word and character error rates for Arabic transcripts, with the normalisation
 * applied before comparison stated here so any number can be reproduced.
 *
 * Normalisation: strip diacritics and tatweel, unify alef/ya/ta-marbuta forms,
 * map Arabic-Indic digits to ASCII, drop punctuation and bidi control marks,
 * collapse whitespace. Nothing else is changed: no stemming, no synonym mapping.
 */
// NFKC decomposes آ into alef + madda, so the combining marks above the harakat are stripped too.
const DIACRITICS = /[\u064B-\u0655\u0670\u0640\u06D6-\u06ED]/g;
const BIDI = /[\u200E\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;
const PUNCT = /[.,!?;:،؛؟"'«»()\[\]{}<>\/\\|ـ_*#@$%^&+=~`-]/g;
const ARABIC_DIGITS = /[\u0660-\u0669]/g;
const PERSIAN_DIGITS = /[\u06F0-\u06F9]/g;

export function normalizeArabic(input: string): string {
  return input
    .normalize('NFKC')
    .replace(BIDI, '')
    .replace(DIACRITICS, '')
    .replace(ARABIC_DIGITS, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(PERSIAN_DIGITS, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(PUNCT, ' ')
    .replace(/[\u0623\u0625\u0622\u0671]/g, '\u0627')
    .replace(/\u0649/g, '\u064A')
    .replace(/\u0629/g, '\u0647')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface ErrorCounts {
  ref: number;
  substitutions: number;
  insertions: number;
  deletions: number;
  /** substitutions + insertions + deletions */
  errors: number;
  rate: number;
}

function align<T>(ref: T[], hyp: T[]): { subs: number; ins: number; del: number } {
  const rows = ref.length + 1;
  const cols = hyp.length + 1;
  const cost: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0));
  const op: string[][] = Array.from({ length: rows }, () => new Array<string>(cols).fill(''));

  for (let i = 1; i < rows; i += 1) {
    cost[i][0] = i;
    op[i][0] = 'del';
  }
  for (let j = 1; j < cols; j += 1) {
    cost[0][j] = j;
    op[0][j] = 'ins';
  }

  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      if (ref[i - 1] === hyp[j - 1]) {
        cost[i][j] = cost[i - 1][j - 1];
        op[i][j] = 'ok';
      } else {
        const sub = cost[i - 1][j - 1] + 1;
        const del = cost[i - 1][j] + 1;
        const ins = cost[i][j - 1] + 1;
        const best = Math.min(sub, del, ins);
        cost[i][j] = best;
        op[i][j] = best === sub ? 'sub' : best === del ? 'del' : 'ins';
      }
    }
  }

  let subs = 0;
  let ins = 0;
  let del = 0;
  let i = ref.length;
  let j = hyp.length;
  while (i > 0 || j > 0) {
    const step = op[i][j];
    if (step === 'ok') {
      i -= 1;
      j -= 1;
    } else if (step === 'sub') {
      subs += 1;
      i -= 1;
      j -= 1;
    } else if (step === 'del') {
      del += 1;
      i -= 1;
    } else {
      ins += 1;
      j -= 1;
    }
  }
  return { subs, ins, del };
}

export function wordErrorRate(reference: string, hypothesis: string): ErrorCounts {
  const ref = normalizeArabic(reference).split(' ').filter(Boolean);
  const hyp = normalizeArabic(hypothesis).split(' ').filter(Boolean);
  const { subs, ins, del } = align(ref, hyp);
  const errors = subs + ins + del;
  return {
    ref: ref.length,
    substitutions: subs,
    insertions: ins,
    deletions: del,
    errors,
    rate: ref.length ? errors / ref.length : 0
  };
}

export function charErrorRate(reference: string, hypothesis: string): ErrorCounts {
  const ref = [...normalizeArabic(reference).replace(/ /g, '')];
  const hyp = [...normalizeArabic(hypothesis).replace(/ /g, '')];
  const { subs, ins, del } = align(ref, hyp);
  const errors = subs + ins + del;
  return {
    ref: ref.length,
    substitutions: subs,
    insertions: ins,
    deletions: del,
    errors,
    rate: ref.length ? errors / ref.length : 0
  };
}

export const pct = (rate: number) => Math.round(rate * 1000) / 10;
