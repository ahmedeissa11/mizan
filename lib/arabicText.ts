import { ArabicShaper } from 'arabic-persian-reshaper';
import bidiFactory from 'bidi-js';

const bidi = bidiFactory();

const BIDI_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Locale-formatted dates and copied text arrive with bidi control marks (RLM,
 * LRM, ALM, embeddings). This module runs the algorithm itself, so they are
 * dropped first: a stray mark can flip a whole line.
 */
export function stripBidiControls(text: string): string {
  return text.replace(BIDI_CONTROLS, '');
}

/**
 * Joins Arabic letters into their contextual presentation forms, keeping the
 * text in logical order. The PDF font engine reverses right-to-left runs on its
 * own, so reshaping is the only preparation a run needs.
 */
export function reshapeArabic(text: string): string {
  if (!text) return '';
  return ArabicShaper.convertArabic(stripBidiControls(text));
}

export interface TextRun {
  text: string;
  rtl: boolean;
  level: number;
}

/**
 * Splits a line into directional runs and returns them in the order they must
 * be drawn left to right. Arabic is drawn as one run (the font engine reverses
 * it), numbers and Latin words as their own runs, so `52` never becomes `25`.
 *
 * The base direction is right-to-left, which is what a report written in Arabic
 * wants: the first word of a line sits at the right edge.
 */
export function visualRuns(input: string): TextRun[] {
  const cleaned = stripBidiControls(input);
  if (!cleaned) return [];

  const embedding = bidi.getEmbeddingLevels(cleaned, 'rtl');
  // bidi-js ships typings that expect a level array here; at runtime the function
  // takes the embedding result, so the cast keeps both sides happy.
  const mirrored = bidi.getMirroredCharactersMap(cleaned, embedding as unknown as Uint8Array);
  const codePoints = Array.from(cleaned);
  const levels = embedding.levels;

  // Map UTF-16 indices (what bidi-js reports) onto whole code points.
  const codePointLevels: number[] = [];
  let unit = 0;
  for (const char of codePoints) {
    const level = levels[unit] ?? 1;
    if (mirrored.has(unit)) {
      const swap = mirrored.get(unit)!;
      codePoints[codePointLevels.length] = swap;
    }
    codePointLevels.push(level);
    unit += char.length;
  }

  const runs: TextRun[] = [];
  let current = '';
  let currentLevel = -1;
  codePoints.forEach((char, index) => {
    const level = codePointLevels[index];
    if (level !== currentLevel) {
      if (current) runs.push({ text: current, rtl: currentLevel % 2 === 1, level: currentLevel });
      current = char;
      currentLevel = level;
    } else {
      current += char;
    }
  });
  if (current) runs.push({ text: current, rtl: currentLevel % 2 === 1, level: currentLevel });

  // Unicode bidi rule L2: from the deepest level up, reverse every contiguous
  // stretch of runs at or above that level.
  const order = runs.map((_, index) => index);
  const deepest = runs.reduce((max, run) => Math.max(max, run.level), 0);
  for (let level = deepest; level >= 1; level -= 1) {
    let i = 0;
    while (i < order.length) {
      if (runs[order[i]].level >= level) {
        let j = i;
        while (j + 1 < order.length && runs[order[j + 1]].level >= level) j += 1;
        const slice = order.slice(i, j + 1).reverse();
        for (let k = 0; k < slice.length; k += 1) order[i + k] = slice[k];
        i = j + 1;
      } else {
        i += 1;
      }
    }
  }

  return order.map((index) => runs[index]);
}

/** True when the string holds at least one Arabic letter. */
export function hasArabic(text: string): boolean {
  return /[\u0620-\u064A\u0660-\u06FF]/.test(text);
}
