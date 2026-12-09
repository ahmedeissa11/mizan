import type { RowResult } from './types';

export interface ExportOptions {
  /** 'fail' keeps only rows that failed; 'all' keeps everything. */
  scope: 'all' | 'fail';
  /** Excluded rows are left out of the dataset unless explicitly requested. */
  includeExcluded?: boolean;
}

/**
 * Which rows leave the platform as a dataset. Excluded rows never appear unless
 * asked for, so an exported file is the dataset the reviewer approved.
 */
export function selectExportRows(rows: RowResult[], options: ExportOptions): RowResult[] {
  const visible = options.includeExcluded ? rows : rows.filter((row) => !row.excluded);
  return options.scope === 'fail' ? visible.filter((row) => row.verdict === 'fail') : visible;
}

/**
 * One export record per row. `text` is always the original row text; a reviewer's
 * correction travels in `corrected`, so the two can never be confused.
 */
/**
 * The one reason that decided the verdict, in words. A review row carries the reason it went to
 * a human; a failed row carries the blocking finding; a passing row carries nothing.
 */
export function verdictReason(row: RowResult): string {
  const review = row.findings.find((f) => f.code === 'shape.single_token');
  if (row.verdict === 'review' && review) return review.message;
  const blocking = row.findings.find((f) => f.severity === 'critical' || f.severity === 'major');
  return row.verdict === 'fail' && blocking ? blocking.message : '';
}

export function toExportRecord(row: RowResult): Record<string, unknown> {
  return {
    row: row.index + 1,
    score: row.score,
    verdict: row.verdict,
    verdict_reason: verdictReason(row),
    audio_file: row.audioFileName ?? '',
    corrected: row.correctedText ?? '',
    recheck_scope: row.correctedText ? (row.metrics.audio ? 'text_only' : 'text') : '',
    excluded: row.excluded ? 'yes' : '',
    rescored_verdict: row.rescoreVerdict ?? '',
    rescored_score: row.rescoreScore ?? '',
    reasons: row.findings.map((f) => f.code).join(' | '),
    reason_details: row.findings.map((f) => f.message).join(' | '),
    chars: row.metrics.chars,
    words: row.metrics.words,
    dialect_lean: row.metrics.dialect.lean,
    dialect_confidence: row.metrics.dialect.confidence,
    chars_per_second: row.metrics.audio?.charsPerSecond ?? '',
    silence_ratio: row.metrics.audio?.silenceRatio ?? '',
    text: row.text
  };
}

export const EXPORT_COLUMNS = [
  'row', 'score', 'verdict', 'verdict_reason', 'audio_file', 'corrected', 'recheck_scope', 'excluded',
  'rescored_verdict', 'rescored_score', 'reasons', 'reason_details',
  'chars', 'words', 'dialect_lean', 'dialect_confidence', 'chars_per_second', 'silence_ratio', 'text'
];
