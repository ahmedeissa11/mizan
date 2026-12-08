export interface ReviewInput {
  correctedText?: string;
  excluded?: boolean;
}

export interface PatchPlan {
  columns: string[];
  values: unknown[];
}

/**
 * Builds the UPDATE for a review action. The original `text` column is
 * deliberately absent: a correction is written beside the row, never over it.
 * `startIndex` is the number of parameters already bound before these values.
 */
export function buildReviewPatch(input: ReviewInput, startIndex: number, rescore?: { score: number; verdict: string; findings: unknown } | null): PatchPlan {
  const columns: string[] = [];
  const values: unknown[] = [];
  let n = startIndex;

  if (typeof input.correctedText === 'string') {
    n += 1;
    columns.push(`corrected_text = $${n}`, 'corrected_at = now()');
    values.push(input.correctedText || null);

    if (input.correctedText && rescore) {
      n += 1;
      columns.push(`rescore_score = $${n}`);
      values.push(rescore.score);
      n += 1;
      columns.push(`rescore_verdict = $${n}`);
      values.push(rescore.verdict);
      n += 1;
      columns.push(`rescore_findings = $${n}::jsonb`);
      values.push(JSON.stringify(rescore.findings));
      columns.push('rescored_at = now()');
    } else if (!input.correctedText) {
      columns.push('rescore_score = NULL', 'rescore_verdict = NULL', 'rescore_findings = NULL', 'rescored_at = NULL');
    }
  }

  if (typeof input.excluded === 'boolean') {
    n += 1;
    columns.push(`excluded = $${n}`);
    values.push(input.excluded);
    columns.push(`excluded_at = ${input.excluded ? 'now()' : 'NULL'}`);
  }

  return { columns, values };
}
