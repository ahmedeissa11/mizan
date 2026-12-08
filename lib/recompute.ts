import { effectiveRow } from './aggregate';
import { summarize } from './checks/score';
import type { BatchSummary, RowResult } from './types';

export interface RecomputedStats {
  summary: BatchSummary;
  /** Rows that count: everything that is not excluded. */
  rows: number;
  excluded: number;
  /** Rows whose verdict changed after a review edit. */
  changed: number;
}

/**
 * Batch statistics rebuilt from the current rows, in one pass, from scratch.
 * Nothing is added to the previous numbers, so a stale snapshot can never be
 * mixed with a fresh one: every recompute replaces the whole summary.
 *
 * A re-checked row contributes its new text result, but keeps its original
 * audio findings, because correcting a transcript does not re-measure the audio.
 */
export function recomputeStats(rows: RowResult[], kind: 'text' | 'audio'): RecomputedStats {
  const active = rows.filter((row) => !row.excluded);
  let changed = 0;

  const effective: RowResult[] = active.map((row) => {
    const current = effectiveRow(row);
    if (current.verdict !== row.verdict) changed += 1;
    return {
      ...row,
      score: current.score,
      verdict: current.verdict,
      findings: [
        ...current.findings.filter((finding) => finding.check !== 'audio'),
        ...row.findings.filter((finding) => finding.check === 'audio')
      ]
    };
  });

  return {
    summary: summarize(effective, kind),
    rows: effective.length,
    excluded: rows.length - active.length,
    changed
  };
}
