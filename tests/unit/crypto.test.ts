import { describe, it, expect } from 'vitest';
import { hashApiKey, verifyApiKey, signHmac } from '../../src/lib/crypto.js';

describe('hashApiKey', () => {
  it('returns a 64-char hex string', () => {
    const hash = hashApiKey('my-secret-key');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic', () => {
    expect(hashApiKey('key')).toBe(hashApiKey('key'));
  });
});

describe('verifyApiKey', () => {
  it('returns true for matching key', () => {
    const hash = hashApiKey('correct-key');
    expect(verifyApiKey('correct-key', hash)).toBe(true);
  });

  it('returns false for wrong key', () => {
    const hash = hashApiKey('correct-key');
    expect(verifyApiKey('wrong-key', hash)).toBe(false);
  });
});

describe('signHmac', () => {
  it('returns a 64-char hex string', () => {
    const sig = signHmac('secret', '{"hello":"world"}');
    expect(sig).toMatch(/^[0-9a-f]{64}$/);
  });

  it('is deterministic for same inputs', () => {
    expect(signHmac('s', 'b')).toBe(signHmac('s', 'b'));
  });

  it('differs with different secret', () => {
    expect(signHmac('s1', 'body')).not.toBe(signHmac('s2', 'body'));
  });
});
