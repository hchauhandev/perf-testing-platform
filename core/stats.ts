export interface Stats {
  count: number;
  failed: number;
  min: number;
  p50: number;
  p90: number;
  p95: number;
  max: number;
}

// Nearest-rank: the smallest value with at least p% of samples at or below it. Always a real observed value.
export function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return NaN;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.max(0, rank - 1)]!;
}

export function computeStats(durations: readonly number[], failed: number): Stats {
  const sorted = [...durations].sort((a, b) => a - b);
  return {
    count: sorted.length,
    failed,
    min: sorted[0] ?? NaN,
    p50: percentile(sorted, 50),
    p90: percentile(sorted, 90),
    p95: percentile(sorted, 95),
    max: sorted[sorted.length - 1] ?? NaN,
  };
}
