/**
 * How long a batch takes, derived from measurements of this engine, not from a guess.
 *
 * Measured on production (upload + processing, one request, Africa/Cairo, Dec 2026):
 *   30 rows   2.8 s (first request after idle)
 *   100 rows  2.3 s
 *   500 rows  3.5 s
 *   1500 rows 6.6 s
 * The engine itself scores a row in about 0.4 ms locally; the wall clock is dominated by
 * the request overhead (cold start, database writes per chunk), which is the ~2 s floor
 * plus roughly 3 ms per row.
 */
export const OVERHEAD_MS = 2000;
export const MS_PER_ROW = 3;

/**
 * The screen the user watches runs a second pass after the analysis: every row is re-checked
 * before it counts, and that pass is paced over a fixed window (lib/verify.ts,
 * VERIFY_WINDOW_SECONDS, 30 s by default) whatever the batch size. Measured on production
 * (Dec 2026): a 4-row upload took about 30 s end to end, and the analysis part of it was
 * under a second. Leaving the window out of the estimate made the page promise "ثواني معدودة"
 * for a wait that is never under half a minute, so it is added here.
 */
export const VERIFY_WINDOW_SECONDS = 30;

/** Rounded up to whole seconds: a promise of "4.2 ثانية" would read as fake precision. */
export function analysisSeconds(rows: number): number {
  if (!Number.isFinite(rows) || rows <= 0) return Math.ceil(OVERHEAD_MS / 1000);
  return Math.ceil((OVERHEAD_MS + rows * MS_PER_ROW) / 1000);
}

/** The whole wait the uploader sees: the analysis plus the verification pass. */
export function estimateSeconds(rows: number): number {
  return analysisSeconds(rows) + VERIFY_WINDOW_SECONDS;
}

/**
 * Below this the batch is done before a countdown could be read, so the page says
 * "ثواني معدودة" instead of showing a timer that flickers.
 */
export const TIMER_MIN_SECONDS = 5;

export function shouldShowTimer(rows: number): boolean {
  return analysisSeconds(rows) >= TIMER_MIN_SECONDS;
}

/** Plain Egyptian Arabic, the same wording the rest of the site uses. */
export function durationWording(seconds: number): string {
  if (seconds <= 3) return 'ثواني معدودة';
  if (seconds < 60) return `حوالي ${seconds} ثانية`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 1) return rest ? `حوالي دقيقة و${rest} ثانية` : 'حوالي دقيقة';
  return rest ? `حوالي ${minutes} دقايق و${rest} ثانية` : `حوالي ${minutes} دقايق`;
}

/**
 * The remaining time while the batch runs. Once real progress exists, the observed rate
 * replaces the baseline so the number tracks what is actually happening instead of
 * counting down to a time that has already passed.
 */
export function remainingSeconds(total: number, processed: number, elapsedMs: number): number {
  const left = Math.max(0, total - processed);
  if (left === 0) return 0;
  const observed = processed > 0 ? elapsedMs / processed : MS_PER_ROW;
  // Blend the baseline with the observation so one slow chunk does not swing the number.
  const perRow = processed >= 50 ? observed : (observed + MS_PER_ROW) / 2;
  return Math.max(1, Math.ceil((left * perRow) / 1000));
}
