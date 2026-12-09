import type { RowResult, Verdict } from './types';

export interface BatchAggregate {
  /** Rows counted, i.e. every row that is not excluded. */
  rows: number;
  pass: number;
  /** Neither a pass nor a failure: a human has to look at it. */
  review: number;
  fail: number;
  acceptance: number;
  avgScore: number;
  excluded: number;
  /** Rows whose verdict changed after a fix. */
  changed: number;
}

/** The row's current state: a re-checked result wins, otherwise the original. */
export function effectiveRow(row: RowResult): { score: number; verdict: Verdict; findings: RowResult['findings'] } {
  if (row.rescoreVerdict) {
    return {
      score: row.rescoreScore ?? row.score,
      verdict: row.rescoreVerdict as Verdict,
      findings: row.rescoreFindings ?? row.findings
    };
  }
  return { score: row.score, verdict: row.verdict, findings: row.findings };
}

/**
 * Batch numbers after review work: excluded rows drop out, re-checked rows use
 * their new verdict. Kept pure so the before/after arithmetic is testable.
 */
export function aggregate(rows: RowResult[]): BatchAggregate {
  const active = rows.filter((row) => !row.excluded);
  const excluded = rows.length - active.length;
  let pass = 0;
  let review = 0;
  let scoreSum = 0;
  let changed = 0;
  for (const row of active) {
    const current = effectiveRow(row);
    if (current.verdict === 'pass') pass += 1;
    if (current.verdict === 'review') review += 1;
    scoreSum += current.score;
    if (current.verdict !== row.verdict) changed += 1;
  }
  const count = active.length;
  return {
    rows: count,
    pass,
    review,
    fail: count - pass - review,
    acceptance: count ? (pass / count) * 100 : 0,
    avgScore: count ? scoreSum / count : 0,
    excluded,
    changed
  };
}
