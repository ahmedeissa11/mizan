import { describe, expect, it } from 'vitest';
import { LAYER_COPY, audioLayers, splitFindings } from '../lib/audioLayers';
import type { AudioMetrics, Finding, RowResult } from '../lib/types';

const audio: AudioMetrics = {
  fileName: 'clip.wav',
  format: 'wav',
  durationSec: 24.3,
  silenceRatio: 0.12,
  sampleRate: 16000,
  channels: 1,
  bitsPerSample: 16,
  charsPerSecond: 14.2,
  wordsPerSecond: 2.5,
  measured: { duration: true, silence: true }
};

const finding = (code: string, check: Finding['check'], severity: Finding['severity'], points: number): Finding => ({
  code,
  check,
  severity,
  points,
  message: code
});

const base: RowResult = {
  index: 0,
  text: 'نص أصلي',
  score: 85,
  verdict: 'fail',
  findings: [finding('script.invisible_chars', 'script', 'major', 15)],
  metrics: { chars: 9, words: 2, dialect: { lean: 'egyptian', confidence: 0.5 } } as unknown as RowResult['metrics'],
  audioFileName: 'clip.wav'
};

const audioRow = (extra: Partial<RowResult> = {}): RowResult => ({
  ...base,
  metrics: { ...base.metrics, audio },
  ...extra
});

describe('audio layers', () => {
  it('splits alignment findings from text findings', () => {
    const { text, alignment } = splitFindings([
      finding('language.not_arabic', 'language', 'major', 15),
      finding('audio.transcript_long', 'audio', 'major', 15)
    ]);
    expect(text.map((f) => f.code)).toEqual(['language.not_arabic']);
    expect(alignment.map((f) => f.code)).toEqual(['audio.transcript_long']);
  });

  it('scores the text layer without the audio points', () => {
    const row = audioRow({
      findings: [finding('script.invisible_chars', 'script', 'major', 15), finding('audio.transcript_long', 'audio', 'major', 15)]
    });
    const layers = audioLayers(row)!;
    expect(layers.text.score).toBe(85);
    expect(layers.alignment.score).toBe(85);
    expect(layers.alignment.findings).toHaveLength(1);
  });

  it('returns null for a text row', () => {
    expect(audioLayers(base)).toBeNull();
  });

  it('marks the alignment as stale once the transcript is corrected', () => {
    const fresh = audioLayers(audioRow())!;
    expect(fresh.alignment.status).toBe('original');
    expect(fresh.rechecked).toBe(false);

    const corrected = audioLayers(audioRow({ correctedText: 'نص مصحّح', rescoreVerdict: 'pass' }))!;
    expect(corrected.alignment.status).toBe('stale');
    expect(corrected.rechecked).toBe(true);
    expect(LAYER_COPY.alignmentStale).toContain('ماتقاسش تاني');
  });

  it('shows the re-checked text result but keeps the original alignment findings', () => {
    const row = audioRow({
      findings: [finding('script.invisible_chars', 'script', 'major', 15), finding('audio.mostly_silence', 'audio', 'major', 15)],
      correctedText: 'نص مصحّح',
      rescoreScore: 100,
      rescoreVerdict: 'pass',
      rescoreFindings: []
    });
    const layers = audioLayers(row)!;
    expect(layers.text.score).toBe(100);
    expect(layers.text.verdict).toBe('pass');
    expect(layers.alignment.findings.map((f) => f.code)).toEqual(['audio.mostly_silence']);
    expect(layers.alignment.status).toBe('stale');
  });

  it('keeps the original measurements when the transcript is corrected', () => {
    const corrected = audioLayers(audioRow({ correctedText: 'نص مصحّح' }))!;
    expect(corrected.measurements).toEqual(audio);
  });

  it('exports the re-check scope so a dataset never implies the audio was re-reviewed', async () => {
    const { toExportRecord } = await import('../lib/exportRows');
    expect(toExportRecord(audioRow({ correctedText: 'نص مصحّح' })).recheck_scope).toBe('text_only');
    expect(toExportRecord({ ...base, correctedText: 'نص مصحّح' }).recheck_scope).toBe('text');
    expect(toExportRecord(audioRow()).recheck_scope).toBe('');
  });
});
