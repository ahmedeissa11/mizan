import type { Finding } from '../types';
import { normalizeForCompare } from './text';

const SENTENCE_SPLIT = /[.!?؟؛\n]+/;

export interface RepetitionAnalysis {
  findings: Finding[];
  topNgramShare: number;
  maxSentenceRepeat: number;
}

export function analyzeRepetition(text: string): RepetitionAnalysis {
  const findings: Finding[] = [];
  const normalized = normalizeForCompare(text);
  const words = normalized.split(' ').filter(Boolean);
  let topNgramShare = 0;

  if (words.length >= 6) {
    const counts = new Map<string, number>();
    for (let i = 0; i + 2 < words.length; i += 1) {
      const gram = `${words[i]} ${words[i + 1]} ${words[i + 2]}`;
      counts.set(gram, (counts.get(gram) || 0) + 1);
    }
    const total = Math.max(1, words.length - 2);
    let bestGram = '';
    let bestCount = 0;
    for (const [gram, count] of counts) {
      if (count > bestCount) {
        bestCount = count;
        bestGram = gram;
      }
    }
    topNgramShare = bestCount / total;
    if (bestCount >= 3 && topNgramShare > 0.12) {
      findings.push({
        code: 'repetition.ngram',
        check: 'repetition',
        severity: 'major',
        points: 15,
        message: `عبارة من تلات كلمات اتكررت ${bestCount} مرات: "${bestGram}". ده تكرار جوّه السطر نفسه.`
      });
    }
  }

  // The 3-gram rule above misses a phrase repeated exactly twice (the 3-gram count is 2) and a
  // phrase repeated inside other words (the share stays under the cut). A phrase of 4+ words
  // that covers at least half of the line is a repeat however the share is computed.
  if (words.length >= 10) {
    let longest = 0;
    let longestCount = 0;
    for (let size = Math.min(12, Math.floor(words.length / 2)); size >= 4; size -= 1) {
      const counts = new Map<string, number>();
      for (let i = 0; i + size - 1 < words.length; i += 1) {
        const gram = words.slice(i, i + size).join(' ');
        counts.set(gram, (counts.get(gram) || 0) + 1);
      }
      let best = 0;
      for (const count of counts.values()) best = Math.max(best, count);
      if (best >= 2) {
        longest = size;
        longestCount = best;
        break;
      }
    }
    const coverage = words.length ? (longest * longestCount) / words.length : 0;
    const already = findings.some((finding) => finding.code === 'repetition.ngram');
    if (!already && longest > 0 && coverage >= 0.5) {
      findings.push({
        code: 'repetition.ngram',
        check: 'repetition',
        severity: 'major',
        points: 15,
        message: `عبارة من ${longest} كلمة اتكررت ${longestCount} مرات وبتغطي ${Math.round(coverage * 100)}% من السطر. ده تكرار جوّه السطر نفسه.`
      });
    }
  }

  // A duplicated sentence with no punctuation is one "sentence" for the split below, so the
  // exact period is checked on the word list: the whole line repeats with period p.
  if (words.length >= 6 && !findings.some((finding) => finding.code === 'repetition.ngram')) {
    for (let period = 3; period <= Math.floor(words.length / 2); period += 1) {
      if (words.length % period !== 0) continue;
      let periodic = true;
      for (let i = period; i < words.length; i += 1) {
        if (words[i] !== words[i - period]) {
          periodic = false;
          break;
        }
      }
      if (periodic) {
        const repeats = words.length / period;
        findings.push({
          code: 'repetition.ngram',
          check: 'repetition',
          severity: 'major',
          points: 15,
          message: `نفس الكلام (${period} كلمة) اتكرر ${repeats} مرات على التوالي في نفس السطر: ده تكرار جوّه السطر.`
        });
        break;
      }
    }
  }

  // Word runs: the same word three times in a row, or a two-word phrase three times in a row.
  // This is padding a reader sees immediately ("النهاردة النهاردة النهاردة … حلو حلو حلو"), and the
  // 3-gram rule above never fires on it because no three-word sequence repeats. Twice is not a
  // finding on purpose: "جدا جدا" and other rhetorical repeats are style, not padding.
  if (!findings.some((finding) => finding.code === 'repetition.ngram')) {
    const run = findWordRun(words);
    if (run) {
      findings.push({
        code: 'repetition.run',
        check: 'repetition',
        severity: 'major',
        points: 15,
        message: run.unit === 1
          ? `نفس الكلمة "${run.text}" اتكررت ${run.times} مرات ورا بعض. ده حشو، مش أسلوب.`
          : `عبارة "${run.text}" اتكررت ${run.times} مرات ورا بعض. ده حشو، مش أسلوب.`
      });
    }
  }

  const sentences = text
    .split(SENTENCE_SPLIT)
    .map((s) => normalizeForCompare(s))
    .filter((s) => s.split(' ').length >= 3);

  const sentenceCounts = new Map<string, number>();
  for (const s of sentences) sentenceCounts.set(s, (sentenceCounts.get(s) || 0) + 1);
  let maxSentenceRepeat = 0;
  for (const count of sentenceCounts.values()) maxSentenceRepeat = Math.max(maxSentenceRepeat, count);

  if (maxSentenceRepeat >= 3) {
    findings.push({
      code: 'repetition.padding',
      check: 'repetition',
      severity: 'major',
      points: 15,
      message: `نفس الجملة مكررة ${maxSentenceRepeat} مرات: ده حشو لزق (copy-paste) بيزوّد حجم الداتا من غير معلومة جديدة.`
    });
  } else if (maxSentenceRepeat === 2) {
    findings.push({
      code: 'repetition.repeated_sentence',
      check: 'repetition',
      severity: 'minor',
      points: 6,
      message: 'فيه جملة اتكررت مرتين بالظبط جوّه نفس السطر.'
    });
  }

  // A duplicated sentence also trips the ngram rules, which charged the same problem twice
  // (21 points instead of 6 or 15). The sentence rules are the more specific description of
  // what is wrong, so when one of them fired the ngram finding for the same words is dropped.
  const sentenceFinding = findings.some((f) => f.code === 'repetition.padding' || f.code === 'repetition.repeated_sentence');
  const deduped = sentenceFinding ? findings.filter((f) => f.code !== 'repetition.ngram') : findings;

  return { findings: deduped, topNgramShare, maxSentenceRepeat };
}

export interface DuplicateHit {
  index: number;
  of: number;
  score: number;
}

function shingles(words: string[], size = 3): Set<string> {
  const set = new Set<string>();
  if (words.length < size) {
    if (words.length > 0) set.add(words.join(' '));
    return set;
  }
  for (let i = 0; i + size - 1 < words.length; i += 1) {
    set.add(words.slice(i, i + size).join(' '));
  }
  return set;
}

/**
 * Near duplicate detection with a shingle index. Only pairs that share at least
 * two shingles are compared, so cost stays close to linear on real batches.
 */
export function findNearDuplicates(texts: string[], threshold = 0.8): Map<number, DuplicateHit> {
  const normalized = texts.map((t) => normalizeForCompare(t));
  const sets = normalized.map((t) => shingles(t.split(' ').filter(Boolean)));
  const index = new Map<string, number[]>();

  sets.forEach((set, row) => {
    for (const shingle of set) {
      const list = index.get(shingle);
      if (list) list.push(row);
      else index.set(shingle, [row]);
    }
  });

  // «والنتيجة» and «النتيجة» are the same word with the conjunction glued on, so the
  // comparison drops a leading و/ف. Short words keep their letters (واحد stays واحد).
  const bareWord = (word: string) => (word.length > 3 ? word.replace(/^[وف]/, '') : word);
  const wordSets = normalized.map((t) => new Set(t.split(' ').filter(Boolean).map(bareWord)));
  const wordCounts = normalized.map((t) => t.split(' ').filter(Boolean).length);
  // A short line that differs in one word («تطبيقها» / «التطبيق») is still the same sentence,
  // so short pairs get a lower bar than long paragraphs where 0.8 means real overlap.
  const SHORT_LINE_WORDS = 12;
  const SHORT_LINE_SIMILARITY = 0.75;
  const hits = new Map<number, DuplicateHit>();

  for (let row = 0; row < sets.length; row += 1) {
    const own = sets[row];
    if (own.size === 0) continue;
    const overlap = new Map<number, number>();
    for (const shingle of own) {
      const list = index.get(shingle);
      if (!list) continue;
      for (const other of list) {
        if (other >= row) continue;
        overlap.set(other, (overlap.get(other) || 0) + 1);
      }
    }
    let best: DuplicateHit | null = null;
    for (const [other, shared] of overlap) {
      if (shared < 2) continue;
      const otherSet = sets[other];
      const union = own.size + otherSet.size - shared;
      const score = union === 0 ? 0 : shared / union;
      if (score >= threshold && (!best || score > best.score)) {
        best = { index: row, of: other, score };
      }
    }
    if (!best) {
      // A reordered sentence («الشغل خلص والنتيجة…» / «النتيجة طلعت والشغل خلص…») shares almost
      // no 3-word window, so the shingle score stays low even though it is the same content.
      // For short lines, compare the word sets instead; a natural pair of sentences does not
      // share 85% of its exact words.
      const ownWords = wordSets[row];
      if (ownWords.size >= 4) {
        for (let other = 0; other < row; other += 1) {
          const otherWords = wordSets[other];
          if (otherWords.size < 4) continue;
          let shared = 0;
          for (const word of ownWords) if (otherWords.has(word)) shared += 1;
          const union = ownWords.size + otherWords.size - shared;
          const score = union === 0 ? 0 : shared / union;
          const bar = wordCounts[row] <= SHORT_LINE_WORDS && wordCounts[other] <= SHORT_LINE_WORDS ? SHORT_LINE_SIMILARITY : 0.85;
          if (score >= bar && (!best || score > best.score)) best = { index: row, of: other, score };
        }
      }
    }
    if (best) hits.set(row, best);
  }

  return hits;
}

/**
 * The longest run of a repeated unit inside one line: a single word, or a phrase of two words,
 * that comes back three times or more with nothing in between. Words shorter than two letters
 * are ignored so a stray "و" or a bare number cannot trip it.
 */
export function findWordRun(words: string[]): { unit: number; times: number; text: string } | null {
  let best: { unit: number; times: number; text: string } | null = null;
  // Emphasis that Arabic repeats on purpose. "جدا جدا" or "خالص خالص" is style, so these words
  // need a fourth repeat before the line counts as padding.
  const emphasis = new Set(['جدا', 'اويا', 'اوي', 'خالص', 'بجد', 'كتير', 'قوي', 'اوى']);
  for (const unit of [1, 2]) {
    let i = 0;
    while (i + unit * 3 <= words.length) {
      const chunk = words.slice(i, i + unit);
      if (chunk.some((word) => word.length < 2)) {
        i += 1;
        continue;
      }
      let times = 1;
      let j = i + unit;
      while (j + unit <= words.length && words.slice(j, j + unit).join(' ') === chunk.join(' ')) {
        times += 1;
        j += unit;
      }
      const need = unit === 1 && emphasis.has(chunk[0]) ? 4 : 3;
      if (times >= need && (!best || times * unit > best.times * best.unit)) {
        best = { unit, times, text: chunk.join(' ') };
      }
      i += times > 1 ? unit * times : 1;
    }
  }
  return best;
}
