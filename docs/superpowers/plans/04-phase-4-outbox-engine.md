# 04 — Phase 4: Webhook Outbox Engine

**Depends on:** Phase 2 (`outbox.repository`, `webhook-config.repository`, `dispatcher` interface, event bus). **Enables:** Phase 5. **Parallelizable with:** Phase 3.

**Objective:** The product's headline reliability feature. Persist every event before delivery, then deliver with exponential backoff (max 5) and crash recovery. **No Redis.**

## Files

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `src/webhooks/http-dispatcher.ts` | `implements IWebhookDispatcher`; one signed HTTP POST, no internal retry |
| Create | `src/webhooks/outbox-writer.ts` | subscribes to event bus → inserts `pending` outbox rows |
| Create | `src/webhooks/outbox-worker.ts` | continuous loop: recover → claim → deliver → settle |
| Test | `tests/integration/outbox-worker.test.ts` | success, retry, exhaust→dead, crash recovery, no double-send |
| Test | `tests/unit/backoff.test.ts` | backoff schedule correctness |

## HTTP dispatcher (`http-dispatcher.ts`)
- Signs the raw JSON body with HMAC-SHA256 using `target.secret`; sends headers `X-Webhook-Signature: sha256=<hex>` and `X-Webhook-Id: <outbox.id>`.
- Sensible timeout (e.g. 10s). Any non-2xx / timeout / network error → `{ ok:false, httpStatus?, error }`.
- **Never retries internally** — that is the worker's job.

## Outbox writer (`outbox-writer.ts`)
- On each `NormalizedWaEvent` whose type is in the active config's `subscribed_events`, insert an outbox row (`status='pending'`, `next_retry_at=now`).
- If no active webhook config exists, still record the event as `pending` (it will be delivered once a config is set) — or skip, per config. **Decision: record as pending**, so events aren't lost if the buyer configures the webhook slightly after linking.

## Outbox worker (`outbox-worker.ts`)
Loop every `WORKER_TICK_MS`:

1. **Recover:** `outbox.recoverStuck(now, stuckThresholdMs=60000)` → re-queue rows stuck in `processing` (crash mid-flight).
2. **Claim:** `outbox.claimBatch(now, limit=20)` (atomic).
3. **Deliver each claimed row:**
   - Load active `webhook_config`. If none/inactive → `markDead` with note (nothing to deliver to).
   - Build payload `{ id, event, timestamp, data }`; call `dispatcher.deliver(target, payload)`.
   - **Success (2xx):** `markSent(id, now)`.
   - **Failure:** `retry_count += 1`; if `>= max_retries (5)` → `markDead(id, error)`; else compute `nextRetryAt` and `reschedule`.
4. **Housekeeping (low frequency):** `cleanupSent(olderThanMs, now)`.

### Backoff (`WEBHOOK_BASE_DELAY_MS=5000`, cap `WEBHOOK_MAX_DELAY_MS=3600000`)
```
delay = min(base * 2^retry_count, maxDelay) + jitter   // jitter ∈ [0, base)
nextRetryAt = now + delay
```
Progression (no jitter), 5 attempts: 5s → 10s → 20s → 40s → 80s → dead.

### Guarantees
- **At-least-once.** A crash after a successful POST but before `markSent` can cause one duplicate delivery → buyer dedups on `X-Webhook-Id`. Documented in `docs/WEBHOOKS.md` (Phase 6).
- **No double-send under normal operation** — atomic claim + single-writer WAL.
- **No loss** — event is durable (`pending`) before any delivery attempt.

## Tasks
- [ ] **4.1** Write `backoff.ts` helper (pure) or inline; **test** the schedule + jitter bounds. Commit.
- [ ] **4.2** Write `http-dispatcher.ts` with HMAC + headers + timeout. **Test:** signature verifies against secret; non-2xx → `ok:false`. Commit.
- [ ] **4.3** Write `outbox-writer.ts` subscribing to the bus. **Test:** subscribed event → one `pending` row; unsubscribed type → no row. Commit.
- [ ] **4.4** Write `outbox-worker.ts` loop (recover→claim→deliver→settle). **Test (integration):**
      (a) 2xx → row `sent`;
      (b) 500 then 2xx → row retried then `sent`;
      (c) always-500 → row `dead` after 5;
      (d) row left `processing` + old `locked_at` → recovered;
      (e) two workers/ticks never deliver same row twice. Commit.
- [ ] **4.5** Wire housekeeping cleanup call at a low interval. Commit.

## Exit Criteria
All worker scenarios pass; a "buyer down then up" simulation delivers the backlog; `dead` rows appear only after 5 attempts; `typecheck`/`lint`/`test` green.
