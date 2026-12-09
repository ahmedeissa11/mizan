/**
 * Arabic wording for the machine values that reach the screen. The codes themselves
 * (`pii.phone`, `repetition.ngram`) stay as they are: they are the API's vocabulary and
 * the same strings the filters and the docs use.
 */

const SEVERITY_LABELS: Record<string, string> = {
  critical: 'حرج',
  major: 'كبير',
  minor: 'صغير'
};

export function severityLabel(severity: string): string {
  return SEVERITY_LABELS[severity] ?? severity;
}

const DIALECT_LABELS: Record<string, string> = {
  msa: 'فصحى',
  egyptian: 'مصري',
  gulf: 'خليجي',
  levantine: 'شامي',
  mixed: 'مختلط',
  unknown: 'غير محدد'
};

export function dialectLabel(lean: string): string {
  return DIALECT_LABELS[lean] ?? lean;
}
