// delay = min(base * 2^retryCount, max) + jitter ∈ [0, base)
export function calcNextRetry(
  retryCount: number,
  baseMs: number,
  maxMs: number,
  jitter = Math.random() * baseMs,
): number {
  return Math.min(baseMs * Math.pow(2, retryCount), maxMs) + jitter;
}
