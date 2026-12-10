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

const CHECK_LABELS: Record<string, string> = {
  script: 'سلامة الترميز',
  language: 'اللغة واللهجة',
  repetition: 'التكرار والحشو',
  shape: 'الشكل والطول',
  audio: 'طول النص / مدة الصوت',
  pii: 'البيانات الشخصية',
  profanity: 'الألفاظ'
};

export function checkLabel(check: string): string {
  return CHECK_LABELS[check] ?? check;
}
