import type { BatchSummary, CheckId, Finding, ReasonCount, RowResult, Severity, Verdict } from '../types';
import { median, percentile } from './shape';

export const SEVERITY_POINTS: Record<Severity, number> = {
  critical: 40,
  major: 15,
  minor: 6,
  info: 0
};

export const PASS_THRESHOLD = 70;

export function scoreRow(findings: Finding[]): { score: number; verdict: Verdict } {
  // ?? not ||: a finding that costs nothing (a bare name is only a hint) must not fall
  // back to its severity's default deduction.
  const total = findings.reduce((sum, f) => sum + (f.points ?? SEVERITY_POINTS[f.severity]), 0);
  const score = Math.max(0, Math.min(100, 100 - total));
  const blocking = findings.some((f) => f.severity === 'critical' || f.severity === 'major');
  if (blocking || score < PASS_THRESHOLD) return { score, verdict: 'fail' };
  // A row that passed every check but is a single word is not a pass and not a failure:
  // one word gives no context to judge quality, dialect or meaning, so it goes to a human.
  // The flag itself costs nothing, so the score is unchanged.
  // A speech comparison the model could not call (its own error band) is not a pass and not a
  // failure: a human has to listen or read. Same rule as the one-word row.
  const needsContext = findings.some((f) => f.code === 'shape.single_token' || f.code === 'audio.speech_uncertain');
  return { score, verdict: needsContext ? 'review' : 'pass' };
}

export const REASON_LABELS: Record<string, string> = {
  'script.broken_encoding': 'ترميز مكسور (U+FFFD)',
  'script.invisible_chars': 'حروف غير مرئية',
  'script.tatweel': 'تطويل زايد',
  'script.diacritics': 'تشكيل كثيف',
  'script.mixed_latin': 'حروف لاتينية جوّه كلمة عربية',
  'script.homoglyph': 'حروف كيريلية/يونانية',
  'language.not_arabic': 'السطر مش عربي',
  'language.mixed_row': 'سطر مختلط اللغة',
  'repetition.ngram': 'تكرار جوّه السطر',
  'repetition.padding': 'حشو مكرر (copy-paste)',
  'repetition.repeated_sentence': 'جملة مكررة',
  'repetition.near_duplicate': 'سطر شبه مكرر من سطر تاني',
  'shape.length_outlier': 'طول شاذ عن الدفعة',
  'shape.too_short': 'سطر قصير جدًا',
  'shape.empty': 'سطر فاضي',
  'shape.single_token': 'كلمة واحدة (سياق مش كافي)',
  'audio.unreadable': 'صوت غير مقروء',
  'audio.empty_transcript': 'ترانسكريبت فاضي',
  'audio.transcript_short': 'النص أقصر من الصوت',
  'audio.transcript_long': 'النص أطول من الصوت',
  'audio.mostly_silence': 'أغلب الصوت سكوت',
  'audio.high_silence': 'سكوت عالي',
  'audio.mismatch': 'تعارض طول النص مع الصوت',
  'audio.speech_mismatch': 'الكلام مش مطابق للنص',
  'audio.speech_uncertain': 'مطابقة الكلام محتاجة مراجعة',
  'audio.speech_unchecked': 'مطابقة الكلام مش متحققة',
  'pii.email': 'بريد إلكتروني',
  'pii.phone': 'رقم موبايل',
  'pii.national_id': 'رقم قومي',
  'pii.card': 'رقم كارت',
  'pii.iban': 'رقم IBAN',
  'pii.person_name': 'اسم شخص محتمل',
  'pii.address': 'عنوان / تفصيل مكاني',
  'profanity.word': 'ألفاظ خارج',
  'profanity.insult': 'سب خفيف / إهانة'
};

export function reasonLabel(code: string): string {
  return REASON_LABELS[code] || code;
}

export function summarize(rows: RowResult[], kind: 'text' | 'audio'): BatchSummary {
  const total = rows.length;
  const pass = rows.filter((r) => r.verdict === 'pass').length;
  const review = rows.filter((r) => r.verdict === 'review').length;
  // A review row is never counted as a pass and never as a failure.
  const fail = total - pass - review;
  const scores = rows.map((r) => r.score);

  const reasonMap = new Map<string, ReasonCount>();
  for (const row of rows) {
    const seen = new Set<string>();
    for (const finding of row.findings) {
      if (seen.has(finding.code)) continue;
      seen.add(finding.code);
      const existing = reasonMap.get(finding.code);
      if (existing) {
        existing.count += 1;
        if (existing.samples.length < 3) existing.samples.push(row.index);
      } else {
        reasonMap.set(finding.code, {
          code: finding.code,
          label: reasonLabel(finding.code),
          check: finding.check,
          severity: finding.severity,
          count: 1,
          samples: [row.index]
        });
      }
    }
  }

  const topReasons = [...reasonMap.values()]
    .sort((a, b) => b.count - a.count || a.code.localeCompare(b.code))
    .slice(0, 10);

  const checks: { check: CheckId; flagged: number }[] = (
    ['script', 'language', 'repetition', 'shape', 'audio', 'pii', 'profanity'] as CheckId[]
  ).map((check) => ({
    check,
    flagged: rows.filter((r) => r.findings.some((f) => f.check === check)).length
  }));

  const lengths = rows.map((r) => r.metrics.chars);
  const dupRows = rows.filter((r) => r.metrics.nearDupOf !== null).length;

  const dialectCounts = new Map<string, number>();
  for (const row of rows) {
    const lean = row.metrics.dialect.lean;
    dialectCounts.set(lean, (dialectCounts.get(lean) || 0) + 1);
  }

  const audioRows = rows.filter((r) => r.metrics.audio);
  const speechVerdicts = audioRows.map((r) => r.metrics.audio?.speech?.verdict ?? 'unchecked');
  const audio = kind === 'audio'
    ? {
        rows: audioRows.length,
        measuredSilence: audioRows.filter((r) => r.metrics.audio?.measured.silence).length,
        flagged: audioRows.filter((r) => r.findings.some((f) => f.check === 'audio')).length,
        speech: {
          checked: speechVerdicts.filter((v) => v !== 'unchecked').length,
          matched: speechVerdicts.filter((v) => v === 'match').length,
          uncertain: speechVerdicts.filter((v) => v === 'uncertain').length,
          mismatch: speechVerdicts.filter((v) => v === 'mismatch').length,
          unchecked: speechVerdicts.filter((v) => v === 'unchecked').length
        }
      }
    : null;

  return {
    total,
    pass,
    fail,
    review,
    passRate: total ? Math.round((pass / total) * 1000) / 10 : 0,
    avgScore: total ? Math.round((scores.reduce((a, b) => a + b, 0) / total) * 10) / 10 : 0,
    medianScore: Math.round(median(scores)),
    topReasons,
    checks,
    length: {
      min: lengths.length ? Math.min(...lengths) : 0,
      median: Math.round(median(lengths)),
      p90: Math.round(percentile(lengths, 90)),
      max: lengths.length ? Math.max(...lengths) : 0
    },
    duplicates: { clusters: dupRows, rows: dupRows },
    dialects: [...dialectCounts.entries()].map(([lean, count]) => ({ lean, rows: count })).sort((a, b) => b.rows - a.rows),
    audio
  };
}
