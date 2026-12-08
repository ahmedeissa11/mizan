export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function mad(values: number[]): number {
  if (values.length === 0) return 0;
  const med = median(values);
  return median(values.map((v) => Math.abs(v - med)));
}

/** Robust z-score (median / MAD). Falls back to standard deviation when MAD is 0. */
export function robustZ(values: number[]): number[] {
  const med = median(values);
  const dev = mad(values);
  if (dev > 0) {
    const scale = 1.4826 * dev;
    return values.map((v) => (v - med) / scale);
  }
  const mean = values.reduce((a, b) => a + b, 0) / Math.max(1, values.length);
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, values.length);
  const sd = Math.sqrt(variance);
  if (sd === 0) return values.map(() => 0);
  return values.map((v) => (v - mean) / sd);
}

export interface LengthStats {
  min: number;
  median: number;
  p90: number;
  max: number;
  z: number[];
}

export function lengthStats(lengths: number[]): LengthStats {
  return {
    min: lengths.length ? Math.min(...lengths) : 0,
    median: median(lengths),
    p90: percentile(lengths, 90),
    max: lengths.length ? Math.max(...lengths) : 0,
    z: robustZ(lengths)
  };
}
