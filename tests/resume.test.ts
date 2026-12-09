import { describe, expect, it } from 'vitest';
import { decideStale, FAIL_AFTER_HOURS, RESUME_AFTER_MINUTES } from '../lib/resume';

const now = new Date('2026-12-09T12:00:00Z');
const ago = (min: number) => new Date(now.getTime() - min * 60_000);

describe('decideStale', () => {
  it('leaves a batch that just made progress alone', () => expect(decideStale(ago(1), now)).toBe('wait'));
  it('resumes a batch idle past the threshold', () => expect(decideStale(ago(RESUME_AFTER_MINUTES + 1), now)).toBe('resume'));
  it('fails a batch idle for hours', () => expect(decideStale(ago(FAIL_AFTER_HOURS * 60 + 1), now)).toBe('fail'));
});
