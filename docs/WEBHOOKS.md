# Webhook Delivery

## Delivery Payload

Every event is delivered as a `POST` to your configured `targetUrl` with this JSON body:

```json
{
  "id": "outbox-row-uuid",
  "event": "message.inbound",
  "timestamp": 1751500000000,
  "data": { ... }
}
```

### `message.inbound` data

```json
{
  "id": "WA-message-id",
  "from": "628123456789@s.whatsapp.net",
  "participant": null,
  "pushName": "Alice",
  "message": { "conversation": "Hello!" }
}
```

### `message.status` data

```json
{
  "id": "WA-message-id",
  "to": "628123456789@s.whatsapp.net",
  "fromMe": true,
  "status": 4
}
```

Status codes: `1` pending · `2` server · `3` delivered · `4` read · `5` played

---

## Signature Verification

Every request includes two headers:

| Header | Value |
|--------|-------|
| `X-Webhook-Signature` | `sha256=<hex>` — HMAC-SHA256 of the **raw JSON body** |
| `X-Webhook-Id` | The `id` field from the payload |

**How to verify (language-agnostic):**

1. Read the raw request body as bytes — **before** JSON parsing.
2. Compute `HMAC-SHA256(secret, rawBody)` using your configured `secret`.
3. Hex-encode the result.
4. Compare with the value after `sha256=` in `X-Webhook-Signature` using a **constant-time** comparison.

**Node.js example:**

```js
import { createHmac, timingSafeEqual } from 'crypto';

function verify(secret, rawBody, signatureHeader) {
  const expected = 'sha256=' + createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(signatureHeader ?? '', 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}
```

**PHP example:**

```php
function verify(string $secret, string $rawBody, string $signatureHeader): bool {
    $expected = 'sha256=' . hash_hmac('sha256', $rawBody, $secret);
    return hash_equals($expected, $signatureHeader);
}
```

---

## Idempotency — `X-Webhook-Id`

Delivery is **at-least-once**: if the gateway crashes after a successful POST but before recording the delivery, the same event will be retried.

**Your endpoint must deduplicate on `X-Webhook-Id`** (= the `id` field).

Recommended: store received IDs in a set or DB table and skip processing if already seen.

---

## Retry Schedule

| Attempt | Delay (approx.) |
|---------|----------------|
| 1 | immediate |
| 2 | 5 s |
| 3 | 10 s |
| 4 | 20 s |
| 5 | 40 s |
| — | → `dead` |

Formula: `delay = min(base × 2^retryCount, maxDelay) + jitter`  
Defaults: `WEBHOOK_BASE_DELAY_MS=5000`, `WEBHOOK_MAX_DELAY_MS=3600000`

After 5 failed attempts the row is marked `dead`. Check counts via `GET /api/v1/status`:
```json
{ "outbox": { "pending": 1, "dead": 3 } }
```

Dead rows are kept for 7 days then cleaned up automatically. There is no built-in requeue — fix your endpoint and re-trigger events from your source if needed.

---

## Your Endpoint Requirements

- Must respond with HTTP `2xx` within **10 seconds**.
- Any non-2xx response or timeout counts as a failure and triggers retry.
- Must handle duplicate deliveries (deduplicate on `X-Webhook-Id`).
- Should return `200` even if processing fails internally (to avoid unnecessary retries from transient application errors).
