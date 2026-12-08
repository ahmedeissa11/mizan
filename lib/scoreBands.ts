import { PASS_THRESHOLD } from './checks/score';

export interface ScoreBand {
  /** Lowest score that still falls in this band. */
  min: number;
  key: 'high' | 'review' | 'low';
  label: string;
  meaning: string;
}

/**
 * The words that sit next to the quality score. This is a stated rule, not a
 * judgement call: the review band starts exactly at the same threshold a single
 * row uses to pass, so the dataset label and the row labels can never disagree.
 */
export const SCORE_BANDS: ScoreBand[] = [
  {
    min: 90,
    key: 'high',
    label: 'جودة عالية',
    meaning: 'معظم السطور عدّت بأسباب قليلة، والدفعة جاهزة للمراجعة السريعة قبل التدريب.'
  },
  {
    min: PASS_THRESHOLD,
    key: 'review',
    label: 'مقبولة مع مراجعة',
    meaning: 'الدفعة فيها سطور محتاجة مراجعة، أو متوسط الدرجات أقل من 90. تتراجع السطور المرسبّة قبل الاستخدام.'
  },
  {
    min: 0,
    key: 'low',
    label: 'محتاجة مراجعة',
    meaning: 'متوسط الدرجات تحت حد النجاح اللي بنستخدمه للسطر الواحد، فالدفعة مش جاهزة للتدريب زي ما هي.'
  }
];

export function scoreBand(score: number): ScoreBand {
  return SCORE_BANDS.find((band) => score >= band.min) ?? SCORE_BANDS[SCORE_BANDS.length - 1];
}
