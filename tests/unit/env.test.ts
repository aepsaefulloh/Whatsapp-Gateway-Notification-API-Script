import { describe, it, expect } from 'vitest';
import { EnvSchema } from '../../src/config/env.js';

describe('EnvSchema', () => {
  it('applies all defaults on empty input', () => {
    const result = EnvSchema.safeParse({});
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.PORT).toBe(3000);
    expect(result.data.LOG_LEVEL).toBe('info');
    expect(result.data.WEBHOOK_MAX_RETRIES).toBe(5);
    expect(result.data.MEDIA_MAX_BYTES).toBe(16 * 1024 * 1024);
  });

  it('coerces PORT string to number', () => {
    const result = EnvSchema.safeParse({ PORT: '8080' });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.PORT).toBe(8080);
  });

  it('rejects invalid LOG_LEVEL', () => {
    const result = EnvSchema.safeParse({ LOG_LEVEL: 'verbose' });
    expect(result.success).toBe(false);
  });

  it('rejects non-positive PORT', () => {
    const result = EnvSchema.safeParse({ PORT: '0' });
    expect(result.success).toBe(false);
  });
});
