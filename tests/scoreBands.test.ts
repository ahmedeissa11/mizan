import { describe, expect, it } from 'vitest';
import { SCORE_BANDS, scoreBand } from '../lib/scoreBands';
import { PASS_THRESHOLD } from '../lib/checks/score';

describe('score bands', () => {
  it('labels the boundaries exactly', () => {
    expect(scoreBand(100).key).toBe('high');
    expect(scoreBand(90).key).toBe('high');
    expect(scoreBand(89.9).key).toBe('review');
    expect(scoreBand(70).key).toBe('review');
    expect(scoreBand(69.9).key).toBe('low');
    expect(scoreBand(0).key).toBe('low');
  });

  it('starts the review band at the same threshold a row passes at', () => {
    const review = SCORE_BANDS.find((band) => band.key === 'review')!;
    expect(review.min).toBe(PASS_THRESHOLD);
  });

  it('covers every score without gaps', () => {
    const sorted = [...SCORE_BANDS].sort((a, b) => b.min - a.min);
    expect(sorted[0].min).toBe(90);
    expect(sorted[sorted.length - 1].min).toBe(0);
  });
});
