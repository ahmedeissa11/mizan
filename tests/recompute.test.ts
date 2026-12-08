import { describe, expect, it } from 'vitest';
import { recomputeStats } from '../lib/recompute';
import type { AudioMetrics, Finding, RowResult } from '../lib/types';

const finding = (code: string, check: Finding['check'], severity: Finding['severity'], points: number): Finding => ({
  code,
  check,
  severity,
  points,
  message: code
});

const audio: AudioMetrics = {
  fileName: 'a.wav',
  format: 'wav',
  durationSec: 10,
  silenceRatio: 0.1,
  sampleRate: 16000,
  channels: 1,
  bitsPerSample: 16,
  charsPerSecond: 12,
  wordsPerSecond: 2,
  measured: { duration: true, silence: true }
};

const row = (index: number, extra: Partial<RowResult> = {}): RowResult => ({
  index,
  text: `سطر ${index}`,
  score: 85,
  verdict: 'fail',
  findings: [finding('script.invisible_chars', 'script', 'major', 15)],
  metrics: { chars: 10, words: 2, dialect: { lean: 'egyptian', confidence: 0.5 } } as unknown as RowResult['metrics'],
  ...extra
});

describe('recompute stats', () => {
  it('counts only rows that are not excluded', () => {
    const stats = recomputeStats([row(0), row(1), row(2, { excluded: true })], 'text');
    expect(stats.rows).toBe(2);
    expect(stats.excluded).toBe(1);
    expect(stats.summary.total).toBe(2);
    expect(stats.summary.pass + stats.summary.fail).toBe(2);
  });

  it('uses the re-checked verdict and counts the row once', () => {
    const stats = recomputeStats(
      [row(0, { correctedText: 'نص مصحّح', rescoreScore: 100, rescoreVerdict: 'pass', rescoreFindings: [] }), row(1)],
      'text'
    );
    expect(stats.summary.total).toBe(2);
    expect(stats.summary.pass).toBe(1);
    expect(stats.summary.fail).toBe(1);
    expect(stats.changed).toBe(1);
    expect(stats.summary.topReasons.map((reason) => reason.code)).toEqual(['script.invisible_chars']);
  });

  it('keeps the original audio findings when only the text was re-checked', () => {
    const stats = recomputeStats(
      [
        row(0, {
          metrics: { ...row(0).metrics, audio },
          findings: [finding('audio.mostly_silence', 'audio', 'major', 15)],
          correctedText: 'نص مصحّح',
          rescoreScore: 100,
          rescoreVerdict: 'pass',
          rescoreFindings: []
        })
      ],
      'audio'
    );
    expect(stats.summary.pass).toBe(1);
    expect(stats.summary.audio?.flagged).toBe(1);
    expect(stats.summary.checks.find((check) => check.check === 'audio')?.flagged).toBe(1);
  });

  it('replaces the whole summary instead of adding to it', () => {
    const once = recomputeStats([row(0)], 'text');
    const twice = recomputeStats([row(0)], 'text');
    expect(twice.summary).toEqual(once.summary);
    expect(twice.summary.total).toBe(1);
  });
});
