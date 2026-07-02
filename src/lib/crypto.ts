import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

export function hashApiKey(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex');
}

export function verifyApiKey(plaintext: string, hash: string): boolean {
  const computed = Buffer.from(hashApiKey(plaintext), 'hex');
  const stored = Buffer.from(hash, 'hex');
  if (computed.length !== stored.length) return false;
  return timingSafeEqual(computed, stored);
}

export function signHmac(secret: string, body: string): string {
  return createHmac('sha256', secret).update(body).digest('hex');
}
