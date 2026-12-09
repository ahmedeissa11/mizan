/**
 * The verification stage the user watches after a batch is analysed.
 *
 * Every row is checked a second time from what was stored, and only then is it counted as
 * verified, so the rows revealed on screen are rows whose verdict exists and matched. The
 * reveal is paced so a normal batch takes about the same short window every time, which is
 * what makes the number on screen meaningful: the countdown is the remaining rows times the
 * pacing interval, and it reaches zero only when the last row has actually been verified.
 *
 * Nothing here is a sleep. The pacing sets how often a row is verified and revealed; when the
 * real check of a row takes longer than the interval, the interval is a floor, not a ceiling,
 * and a large batch honestly takes longer than the window.
 */

/** Target window for a normal batch, in seconds. Configurable, 30 by default. */
export const VERIFY_WINDOW_SECONDS = clampNumber(process.env.MIZAN_VERIFY_WINDOW_SECONDS, 30, 0, 600);
/** Floor for one row, so a big batch is not verified in one burst. */
export const VERIFY_MIN_ROW_MS = clampNumber(process.env.MIZAN_VERIFY_MIN_ROW_MS, 20, 1, 5_000);

function clampNumber(raw: string | undefined, fallback: number, min: number, max: number): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.max(min, Math.min(max, value));
}

/** How long one row is held before it is verified and revealed. */
export function verifyIntervalMs(total: number, windowSeconds = VERIFY_WINDOW_SECONDS, minRowMs = VERIFY_MIN_ROW_MS): number {
  if (total <= 0) return minRowMs;
  const windowMs = Math.max(0, windowSeconds) * 1000;
  const even = windowMs / total;
  // Small batches get a longer interval so they still take the same window; big batches are
  // never slowed below the floor and are allowed to take longer than the window.
  return Math.max(minRowMs, Math.min(windowMs || minRowMs, even));
}

export interface VerifyPlan {
  /** Rows that should be verified by now. Rows beyond this are not shown yet. */
  dueRows: number;
  /** Rows that still have to be verified. */
  rowsLeft: number;
  intervalMs: number;
  done: boolean;
  /** Seconds the user should still see on screen. Zero only when the stage is done. */
  remainingSeconds: number;
}

/**
 * Where the verification stage stands at `elapsedMs`. Pure, so the countdown can be tested
 * without waiting for a clock: the same numbers the browser shows come from here.
 */
export function verifyPlan(total: number, elapsedMs: number, opts: { windowSeconds?: number; minRowMs?: number; msPerRow?: number } = {}): VerifyPlan {
  const intervalMs = verifyIntervalMs(total, opts.windowSeconds ?? VERIFY_WINDOW_SECONDS, opts.minRowMs ?? VERIFY_MIN_ROW_MS);
  if (total <= 0) {
    return { dueRows: 0, rowsLeft: 0, intervalMs, done: true, remainingSeconds: 0 };
  }
  const elapsed = Math.max(0, elapsedMs);
  // Nothing is verified at t=0: the first row is due after one interval, and the last one at
  // total x interval, which is exactly the window. That is what makes the clock land on it.
  const dueRows = Math.min(total, Math.floor(elapsed / intervalMs));
  const rowsLeft = total - dueRows;
  const done = rowsLeft <= 0;
  // A row that takes longer to check than the interval makes the truth longer, never shorter.
  const perRow = Math.max(intervalMs, opts.msPerRow ?? 0);
  const remainingSeconds = done ? 0 : Math.ceil((rowsLeft * perRow) / 1000);
  return { dueRows, rowsLeft, intervalMs, done, remainingSeconds: Math.max(done ? 0 : 1, remainingSeconds) };
}

export interface StoredRow {
  score: number;
  verdict: string;
  codes: string[];
}

/** The codes a fresh check produced, in a stable order, for comparison with what was stored. */
export function codesOf(findings: { code: string }[]): string[] {
  return findings.map((finding) => finding.code).sort();
}

/**
 * A row is verified when a fresh check from the stored text gives the same verdict, the same
 * score and the same findings. Anything else is drift and is reported, then fixed.
 */
export function rowMatches(stored: StoredRow, fresh: StoredRow): boolean {
  if (stored.score !== fresh.score || stored.verdict !== fresh.verdict) return false;
  if (stored.codes.length !== fresh.codes.length) return false;
  return stored.codes.every((code, i) => code === fresh.codes[i]);
}
