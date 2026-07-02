import { signHmac } from '../lib/crypto.js';
import type { IWebhookDispatcher, DeliveryTarget, DeliveryResult } from './dispatcher.js';

const TIMEOUT_MS = 10_000;

export class HttpDispatcher implements IWebhookDispatcher {
  async deliver(target: DeliveryTarget, payload: Record<string, unknown>): Promise<DeliveryResult> {
    const body = JSON.stringify(payload);
    const sig = signHmac(target.secret, body);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);

    try {
      const res = await fetch(target.targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Webhook-Signature': `sha256=${sig}`,
          'X-Webhook-Id': target.outboxId,
        },
        body,
        signal: ac.signal,
      });

      if (!res.ok) {
        return { ok: false, httpStatus: res.status, error: `HTTP ${res.status}` };
      }
      return { ok: true, httpStatus: res.status };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    } finally {
      clearTimeout(timer);
    }
  }
}
