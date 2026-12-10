import type { AudioMetrics, Finding, RowResult, Verdict } from './types';
import { scoreRow } from './checks/score';

/**
 * An audio batch produces three separate result sets, and they must never be
 * mixed in what we show:
 *  1. the text checks, which run on the transcript and can be re-run;
 *  2. the audio measurements, taken once from the uploaded file (duration,
 *     silence, sample rate, characters per second);
 *  3. the text-to-audio alignment, which compares the transcript to the file.
 * A corrected transcript re-runs (1) only: the file was not re-measured and (3)
 * still describes the original text.
 */
export function splitFindings(findings: Finding[]): { text: Finding[]; alignment: Finding[] } {
  const text: Finding[] = [];
  const alignment: Finding[] = [];
  for (const finding of findings) {
    if (finding.check === 'audio') alignment.push(finding);
    else text.push(finding);
  }
  return { text, alignment };
}

export type AlignmentStatus = 'original' | 'stale';

export interface AudioLayers {
  text: { findings: Finding[]; score: number; verdict: Verdict };
  measurements: AudioMetrics;
  alignment: { findings: Finding[]; score: number; verdict: Verdict; status: AlignmentStatus };
  /** The transcript was corrected after the audio was measured. */
  rechecked: boolean;
}

/**
 * The three layers for one audio row, or null when the row has no audio.
 * The text layer follows the row's current state (a re-check wins when there is
 * one). The alignment layer always describes the original check, because the
 * file was never measured again.
 */
export function audioLayers(row: RowResult): AudioLayers | null {
  if (!row.metrics.audio) return null;
  const original = splitFindings(row.findings);
  const rechecked = Boolean(row.correctedText);
  const rescored = rechecked && row.rescoreVerdict ? splitFindings(row.rescoreFindings ?? []) : null;

  const text = rescored
    ? {
        findings: rescored.text,
        score: row.rescoreScore ?? 0,
        verdict: row.rescoreVerdict as Verdict
      }
    : { findings: original.text, ...scoreRow(original.text) };

  const alignmentScore = scoreRow(original.alignment);
  return {
    text,
    measurements: row.metrics.audio,
    alignment: {
      findings: original.alignment,
      score: alignmentScore.score,
      verdict: alignmentScore.verdict,
      status: rechecked ? 'stale' : 'original'
    },
    rechecked
  };
}

export const LAYER_COPY = {
  textTitle: 'فحص النص',
  measurementsTitle: 'قياسات الصوت الأصلية',
  alignmentTitle: 'طول النص مقابل مدة الصوت',
  measurementsNote: 'مقاسة على الملف الأصلي وقت الرفع، وبتفضل زي ما هي مهما اتصلح النص.',
  alignmentOriginal: 'محسوب على النص الأصلي والصوت الأصلي.',
  alignmentStale: 'النص اتصلح بعد القياس، فالتطابق ده لسه بيتكلم عن النص الأصلي، والصوت ماتقاسش تاني.',
  textRechecked: 'فحص النص اتعاد على النص المصحّح.',
  textOriginal: 'الفحص النصي على النص الأصلي.'
} as const;
