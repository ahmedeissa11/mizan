import { describe, expect, it } from 'vitest';
import { reshapeArabic, visualRuns, stripBidiControls, hasArabic } from '../lib/arabicText';

const cps = (s: string) => Array.from(s).map((ch) => ch.codePointAt(0)!.toString(16)).join(' ');

describe('reshapeArabic', () => {
  it('joins letters into contextual presentation forms', () => {
    // alef cannot join forward, so beh stays isolated (FE8F); logical order is kept
    expect(cps(reshapeArabic('اب'))).toBe('fe8d fe8f');
  });

  it('does not reorder', () => {
    expect(cps(reshapeArabic('اب'))).not.toBe(cps(reshapeArabic('با')));
  });

  it('leaves a latin token alone', () => {
    expect(reshapeArabic('transcript.long_word')).toBe('transcript.long_word');
  });

  it('drops bidi control marks', () => {
    expect(stripBidiControls('\u200Fسلام\u200F')).toBe('سلام');
  });
});

describe('visualRuns', () => {
  it('keeps a pure latin line in one left-to-right run', () => {
    const runs = visualRuns('transcript.long_word');
    expect(runs).toHaveLength(1);
    expect(runs[0].rtl).toBe(false);
    expect(runs[0].text).toBe('transcript.long_word');
  });

  it('puts the last word of an arabic line first on the left', () => {
    const runs = visualRuns('سطر 52 من 100');
    expect(runs[0].text.trim()).toBe('100');
    expect(runs[runs.length - 1].text.trim()).toBe('سطر');
  });

  it('keeps a number in its own left-to-right run, digits in order', () => {
    const runs = visualRuns('النسبة 78.2%');
    const number = runs.find((run) => run.text.includes('78.2'));
    expect(number).toBeTruthy();
    expect(number!.rtl).toBe(false);
    expect(number!.text).not.toContain('2.87');
  });

  it('marks arabic runs as right-to-left', () => {
    const runs = visualRuns('كلام عربي');
    expect(runs.length).toBeGreaterThan(0);
    expect(runs.every((run) => run.rtl)).toBe(true);
  });

  it('returns nothing for empty input', () => {
    expect(visualRuns('')).toEqual([]);
  });

  it('detects arabic text', () => {
    expect(hasArabic('سلام')).toBe(true);
    expect(hasArabic('hello')).toBe(false);
  });
});
