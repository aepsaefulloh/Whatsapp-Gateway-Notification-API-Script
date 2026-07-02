# 02 — Phase 2: Interfaces & Data Layer

**Depends on:** Phase 1. **Enables:** Phases 3, 4, 5.

**Objective:** Define the three interface contracts, then implement every repository against SQLite. This is the decoupling backbone — no Baileys or Fastify code here, so all of it is testable in isolation against a real temp DB.

## Files

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `src/providers/whatsapp.provider.ts` | **interface** `IWhatsAppProvider` + `NormalizedWaEvent`, `ConnectionState`, DTO types |
| Create | `src/repositories/session.repository.ts` | `ISessionRepository` interface **and** SQLite impl |
| Create | `src/repositories/apikey.repository.ts` | API-key CRUD + verify + touch `last_used_at` |
| Create | `src/repositories/webhook-config.repository.ts` | upsert/read single active config |
| Create | `src/repositories/outbox.repository.ts` | insert, atomic claim, mark sent/dead, reschedule, recover stuck, cleanup |
| Create | `src/webhooks/dispatcher.ts` | **interface** `IWebhookDispatcher` + `DeliveryTarget`, `DeliveryResult` |
| Test | `tests/integration/session.repository.test.ts` | atomic save/load/clear |
| Test | `tests/integration/apikey.repository.test.ts` | hash storage, verify, ip allowlist json |
| Test | `tests/integration/outbox.repository.test.ts` | claim never double-issues; reschedule sets backoff; recovery |

## Interface contracts

### `IWhatsAppProvider` (`src/providers/whatsapp.provider.ts`)
```typescript
export type ConnectionState =
  | 'disconnected' | 'connecting' | 'qr_pending' | 'connected' | 'logged_out';

export interface QrResult { qr: string; expiresAt: number; }
export interface SendResult { messageId: string; timestamp: number; }
export interface MediaPayload {
  toJid: string;
  media: Buffer | { url: string };
  mimeType: string;
  fileName?: string;
  caption?: string;
}
export type NormalizedWaEvent =
  | { type: 'message.inbound';   data: Record<string, unknown> }
  | { type: 'message.status';    data: Record<string, unknown> }
  | { type: 'connection.update'; data: { state: ConnectionState } };

export interface IWhatsAppProvider {
  connect(): Promise<void>;
  requestQr(): Promise<QrResult>;
  getConnectionState(): ConnectionState;
  sendText(toJid: string, text: string): Promise<SendResult>;
  sendMedia(payload: MediaPayload): Promise<SendResult>;
  disconnect(): Promise<void>;
  onEvent(handler: (event: NormalizedWaEvent) => void): void;
}
```

### `ISessionRepository` (`src/repositories/session.repository.ts`)
```typescript
export interface ISessionRepository {
  loadCreds(): Promise<Record<string, unknown> | null>;
  saveCreds(creds: Record<string, unknown>): Promise<void>;
  getKeys(type: string, ids: string[]): Promise<Record<string, unknown>>;
  setKeys(type: string, data: Record<string, unknown>): Promise<void>;
  setConnectionState(state: ConnectionState, linkedNumber?: string): Promise<void>;
  clear(): Promise<void>;
}
```

### `IWebhookDispatcher` (`src/webhooks/dispatcher.ts`)
```typescript
export interface DeliveryTarget { url: string; secret: string; }
export interface DeliveryResult { ok: boolean; httpStatus?: number; error?: string; }

export interface IWebhookDispatcher {
  /** Single attempt only. Retry scheduling is owned by the outbox worker. */
  deliver(target: DeliveryTarget, payload: object): Promise<DeliveryResult>;
}
```

## Outbox repository — required methods (contract, impl in-phase)
- `insert(event)` → new `pending` row, `next_retry_at = now`.
- `claimBatch(now, limit)` → **atomic** transaction: select eligible (`status='pending' AND next_retry_at<=now`), `UPDATE ... SET status='processing', locked_at=now`, return claimed rows. Single-writer WAL guarantees no double-claim.
- `markSent(id, now)`.
- `reschedule(id, retryCount, nextRetryAt, errorLog)` → back to `pending`.
- `markDead(id, errorLog)`.
- `recoverStuck(now, thresholdMs)` → rows in `processing` with `locked_at < now - threshold` → `pending`, `next_retry_at=now`.
- `cleanupSent(olderThanMs, now)` → delete old `sent` rows.
- `counts()` → `{ pending, dead }` for `/status`.

## Tasks
- [ ] **2.1** Write `whatsapp.provider.ts` interface + types. `typecheck`. Commit.
- [ ] **2.2** Write `dispatcher.ts` interface + types. `typecheck`. Commit.
- [ ] **2.3** Implement `session.repository.ts`. **Test:** save→load round-trip; keys get/set; `clear` wipes; state update persists. Commit.
- [ ] **2.4** Implement `apikey.repository.ts`. **Test:** create returns plaintext once; stored value is hash; verify(active) ok; verify(inactive) fails; ip allowlist round-trips as JSON. Commit.
- [ ] **2.5** Implement `webhook-config.repository.ts`. **Test:** upsert single active row; `secret` never selected by read-for-display method. Commit.
- [ ] **2.6** Implement `outbox.repository.ts` methods above. **Test:** two sequential `claimBatch` calls never return the same row; `reschedule` writes backoff + increments; `recoverStuck` re-queues; `counts` accurate. Commit.

## Exit Criteria
All repositories pass integration tests against a real temp SQLite DB; claim logic proven race-safe; `typecheck`/`lint`/`test` green.
