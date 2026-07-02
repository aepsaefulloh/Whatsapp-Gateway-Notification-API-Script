import { describe, it, expect } from 'vitest';
import { calcNextRetry } from '../../src/webhooks/backoff.js';

const BASE = 5_000;
const MAX = 3_600_000;

describe('calcNextRetry', () => {
  it('produces correct exponential schedule (no jitter)', () => {
    const schedule = [0, 1, 2, 3, 4].map((r) => calcNextRetry(r, BASE, MAX, 0));
    expect(schedule).toEqual([5_000, 10_000, 20_000, 40_000, 80_000]);
  });

  it('caps at maxMs', () => {
    expect(calcNextRetry(30, BASE, MAX, 0)).toBe(MAX);
  });

  it('jitter is within [0, base)', () => {
    for (let i = 0; i < 50; i++) {
      const delay = calcNextRetry(0, BASE, MAX);
      expect(delay).toBeGreaterThanOrEqual(BASE);
      expect(delay).toBeLessThan(BASE * 2);
    }
  });
});
