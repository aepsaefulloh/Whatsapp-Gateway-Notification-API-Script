# Technical Blueprint — Self-Hosted WhatsApp Gateway & Notification API

> **Status:** Source of Truth (v1.0)
> **Date:** 2026-07-02
> **Owner:** Floothink
> **Scope:** CodeCanyon (Envato Market) commercial script — single-number MVP, modular for Pro upgrade
> **Nature of this document:** Architecture & contract definitions only. No application implementation logic. Interfaces and Zod schemas below are *contracts*, not implementations — they define boundaries, not behavior.

---

## 0. Decisions Locked (Brainstorming Outcomes)

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Core library | **Baileys** (`@whiskeysockets/baileys`) | ~50MB RAM, no browser, active maintenance, best for future multi-session |
| Session storage (v1) | **SQLite (WAL mode)** via `better-sqlite3` | No extra service, atomic writes, restart-safe, VPS-friendly |
| Webhook delivery | **Outbox Pattern (SQLite) + interval worker** | Zero event loss without forcing Redis on the buyer |
| Deployment target | **Docker (`docker-compose up`)** | Consistent across servers, best install DX |
| Product scope (v1) | **Single-number**, developer/webhook-first | Multi-number + Redis reserved for future "Pro" |
| License model | **Single-price, one package** | Simpler listing; Pro is a future separate product |

### Critical Correction — No Headless Browser
Baileys speaks the WhatsApp Web WebSocket binary protocol directly. It does **not** use Puppeteer, Chromium, or any headless browser. The Docker image therefore ships **without** browser native dependencies. Any guidance elsewhere assuming a Chromium runtime applies to `whatsapp-web.js` (rejected) and must be ignored for this project.

---

## 1. System Overview & Tech Stack

### 1.1 What this product is
A self-hosted HTTP API that lets a developer connect **one** WhatsApp number and:
1. Authenticate via QR code (link a device).
2. Send text and media messages programmatically.
3. Receive inbound messages and delivery/status events, delivered reliably to the buyer's own server via **webhooks**.

The product's headline value is **reliable webhook delivery** — no event is lost even if the buyer's server or the Node process restarts.

### 1.2 Tech stack
| Layer | Technology | Notes |
|-------|-----------|-------|
| Runtime | Node.js 20 LTS | Baileys requires Node 17+; 20 LTS for stability/support window |
| Language | TypeScript (strict mode) | `strict: true`, no implicit `any` |
| HTTP framework | Fastify | Lower overhead than Express, first-class schema/validation hooks, good for VPS |
| WhatsApp engine | `@whiskeysockets/baileys` | Wrapped behind `IWhatsAppProvider` |
| Persistence | SQLite (WAL mode) via `better-sqlite3` | Synchronous, fast, single-file, atomic |
| Validation | **Zod** | Single source of truth for request shape + TS types via `z.infer` |
| Auth | API key (hashed at rest) + optional IP allowlist | No JWT — over-engineering for this use case |
| Rate limiting | `@fastify/rate-limit` (sliding window) | Separate read vs write budgets |
| Process mgr | Docker (primary) / PM2 (documented alternative) | |
| Logging | `pino` (structured JSON) | Redact secrets by default |

### 1.3 High-level component map
```
                 ┌─────────────────────────────────────────────┐
 Buyer's server  │            WhatsApp Gateway (Docker)         │
 ─────────────►  │  ┌───────────┐   ┌────────────────────────┐  │
   REST calls    │  │ API Layer │──►│  Application Services   │  │
                 │  │ (Fastify) │   │ (message/auth/webhook)  │  │
                 │  └─────┬─────┘   └───────┬────────────────┘  │
                 │        │                 │                   │
                 │   Auth + Zod +           ▼                   │
                 │   RateLimit    ┌──────────────────┐          │
                 │                │ IWhatsAppProvider │◄──┐      │
                 │                │  (BaileysProvider)│   │      │
                 │                └────────┬──────────┘   │      │
                 │                         │ events       │      │
                 │                         ▼              │      │
                 │                ┌──────────────────┐    │      │
                 │                │ Internal EventBus │    │      │
                 │                └────────┬──────────┘    │      │
                 │                         ▼               │      │
                 │             ┌───────────────────────┐   │      │
                 │             │  Outbox Writer         │   │      │
                 │             └───────────┬───────────┘   │      │
                 │                         ▼               │      │
                 │   ┌──────────────────────────────────┐ │      │
                 │   │        SQLite (WAL mode)          │ │      │
                 │   │  sessions │ api_keys │ outbox │   │ │      │
                 │   │           │          │ config  │  │ │      │
                 │   └───────────────────────┬──────────┘ │      │
                 │                            │            │      │
                 │              ┌─────────────▼──────────┐ │      │
   Webhook POST  │◄─────────────│  Outbox Worker         │ │      │
 (to buyer URL)  │              │ (IWebhookDispatcher)   │─┘      │
                 │              └────────────────────────┘        │
                 └─────────────────────────────────────────────┘
```

### 1.4 Data flow (inbound event → buyer)
1. Baileys emits an inbound message / status change.
2. `BaileysProvider` normalizes it and publishes to the **internal EventBus**.
3. **Outbox Writer** persists the event as a row in `webhook_outbox` (`status = 'pending'`). *The event is durable at this instant.*
4. **Outbox Worker** (interval loop) claims pending rows, POSTs to the buyer's configured webhook URL, and updates row status (`sent` / `failed` / `dead`) with backoff scheduling.

### 1.5 Data flow (outbound send)
1. Buyer calls `POST /api/v1/messages/send-text`.
2. Auth middleware validates API key + rate budget.
3. Zod validates body → typed DTO.
4. `MessageService` calls `IWhatsAppProvider.sendText()`.
5. Response returns the WhatsApp message id + accepted status.

---

## 2. Modular Architecture & Interfaces

All heavy/replaceable subsystems sit behind interfaces so the v1 → Pro path is "swap an adapter," not "rewrite the app." These are **contracts** — implementation classes are written in a later session.

### 2.1 `IWhatsAppProvider`
Abstracts the WhatsApp engine. `BaileysProvider` is the only v1 implementation.

```typescript
export type ConnectionState =
  | 'disconnected'
  | 'connecting'
  | 'qr_pending'
  | 'connected'
  | 'logged_out';

export interface QrResult {
  qr: string;            // raw QR string (buyer renders it)
  expiresAt: number;     // epoch ms
}

export interface SendResult {
  messageId: string;     // WhatsApp-assigned id
  timestamp: number;     // epoch ms accepted
}

export interface MediaPayload {
  toJid: string;                       // normalized WhatsApp JID
  media: Buffer | { url: string };     // buffer or remote url
  mimeType: string;
  fileName?: string;
  caption?: string;
}

export interface IWhatsAppProvider {
  /** Idempotent. Starts (or resumes) the socket using persisted session. */
  connect(): Promise<void>;

  /** Requests a fresh QR when not yet linked. Throws if already connected. */
  requestQr(): Promise<QrResult>;

  getConnectionState(): ConnectionState;

  sendText(toJid: string, text: string): Promise<SendResult>;
  sendMedia(payload: MediaPayload): Promise<SendResult>;

  /** Graceful shutdown; flushes creds. */
  disconnect(): Promise<void>;

  /** Subscribe to normalized inbound/status events (feeds the EventBus). */
  onEvent(handler: (event: NormalizedWaEvent) => void): void;
}

export type NormalizedWaEvent =
  | { type: 'message.inbound'; data: InboundMessage }
  | { type: 'message.status';  data: MessageStatusUpdate }
  | { type: 'connection.update'; data: { state: ConnectionState } };
```

### 2.2 `ISessionRepository`
Replaces Baileys' demo `useMultiFileAuthState`. SQLite-backed, atomic. Pro can swap in a Redis adapter with no service-layer change.

```typescript
export interface ISessionRepository {
  /** Returns the full auth credential blob, or null if unlinked. */
  loadCreds(): Promise<Record<string, unknown> | null>;

  /** Atomically persists updated creds (single-writer, WAL). */
  saveCreds(creds: Record<string, unknown>): Promise<void>;

  /** Key-value signal store used by Baileys (pre-keys, sender-keys, etc). */
  getKeys(type: string, ids: string[]): Promise<Record<string, unknown>>;
  setKeys(type: string, data: Record<string, unknown>): Promise<void>;

  /** Wipes session (used on logout). */
  clear(): Promise<void>;
}
```

### 2.3 `IWebhookDispatcher`
Abstracts *how* an outbox row gets delivered. v1 = HTTP POST with retry; Pro = BullMQ/Redis.

```typescript
export interface DeliveryTarget {
  url: string;
  secret: string;        // used to sign payload (HMAC-SHA256)
}

export interface DeliveryResult {
  ok: boolean;
  httpStatus?: number;
  error?: string;        // stored to error_log on failure
}

export interface IWebhookDispatcher {
  /**
   * Attempts a single delivery. MUST NOT retry internally —
   * retry scheduling is owned by the Outbox Worker so backoff
   * state lives in one place (the DB).
   */
  deliver(target: DeliveryTarget, payload: object): Promise<DeliveryResult>;
}
```

> **Design note:** retry/backoff logic deliberately lives in the **Outbox Worker**, not the dispatcher. The dispatcher does one delivery attempt and reports the result. This keeps backoff state durable (in SQLite) and makes the Redis/BullMQ Pro swap trivial.

---

## 3. Database Schema (SQLite, WAL mode)

`PRAGMA journal_mode=WAL;` and `PRAGMA foreign_keys=ON;` set at boot. All timestamps are epoch-ms integers (portable, no TZ ambiguity).

### 3.1 `whatsapp_sessions`
Single-number v1 uses a fixed `session_id = 'default'`. Column exists now so Pro multi-session needs no migration.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `session_id` | TEXT | PK | `'default'` in v1; unique per number in Pro |
| `creds_json` | TEXT | NOT NULL | Serialized Baileys auth creds (JSON) |
| `keys_json` | TEXT | NULL | Serialized signal keys blob (JSON) |
| `connection_state` | TEXT | NOT NULL DEFAULT `'disconnected'` | Mirror of last known state |
| `linked_number` | TEXT | NULL | E.164 number once linked (display/health) |
| `created_at` | INTEGER | NOT NULL | |
| `updated_at` | INTEGER | NOT NULL | |

### 3.2 `api_keys`
Keys are **hashed** (SHA-256) at rest; the plaintext key is shown once at generation and never stored.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | TEXT | PK | UUID |
| `key_hash` | TEXT | NOT NULL UNIQUE | SHA-256 of the API key |
| `label` | TEXT | NULL | Human label (e.g. "prod-crm") |
| `ip_allowlist` | TEXT | NULL | JSON array of allowed IPs/CIDRs; null = any |
| `is_active` | INTEGER | NOT NULL DEFAULT 1 | 0 disables without deleting |
| `last_used_at` | INTEGER | NULL | |
| `created_at` | INTEGER | NOT NULL | |

### 3.3 `webhook_config`
Single row in v1 (single number). Broken out so Pro can key by session.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | TEXT | PK | |
| `session_id` | TEXT | NOT NULL FK → `whatsapp_sessions` | |
| `target_url` | TEXT | NOT NULL | Buyer's HTTPS endpoint |
| `secret` | TEXT | NOT NULL | Used for HMAC signature header |
| `subscribed_events` | TEXT | NOT NULL | JSON array (e.g. `["message.inbound","message.status"]`) |
| `is_active` | INTEGER | NOT NULL DEFAULT 1 | |
| `created_at` | INTEGER | NOT NULL | |
| `updated_at` | INTEGER | NOT NULL | |

### 3.4 `webhook_outbox`
The heart of reliable delivery.

| Column | Type | Constraints | Description |
|--------|------|-------------|-------------|
| `id` | TEXT | PK | UUID (also the idempotency key sent to buyer) |
| `session_id` | TEXT | NOT NULL | |
| `event_type` | TEXT | NOT NULL | e.g. `message.inbound` |
| `payload_json` | TEXT | NOT NULL | Full normalized event payload (JSON) |
| `status` | TEXT | NOT NULL DEFAULT `'pending'` | `pending` \| `processing` \| `sent` \| `failed` \| `dead` |
| `retry_count` | INTEGER | NOT NULL DEFAULT 0 | Attempts made so far |
| `max_retries` | INTEGER | NOT NULL DEFAULT 8 | Config-driven ceiling |
| `next_retry_at` | INTEGER | NOT NULL | Epoch-ms; worker only claims rows where `next_retry_at <= now` |
| `locked_at` | INTEGER | NULL | Concurrency guard (see §5) |
| `error_log` | TEXT | NULL | Last error string / HTTP status detail |
| `created_at` | INTEGER | NOT NULL | |
| `sent_at` | INTEGER | NULL | Set when `status='sent'` |

**Indexes**
- `idx_outbox_claim` on `(status, next_retry_at)` — the worker's hot query.
- `idx_outbox_created` on `(created_at)` — housekeeping/cleanup.

**Status lifecycle**
```
pending ──claim──► processing ──success──► sent
   ▲                    │
   └──backoff/retry──────┴──exhausted(max_retries)──► dead
```
(`failed` is a transient marker for a single failed attempt before `next_retry_at` is recomputed back to `pending`-eligible; `dead` is terminal.)

---

## 4. API Endpoint Design

**Conventions**
- Base path: `/api/v1`
- Auth: header `X-API-Key: <key>` on all endpoints except health.
- All responses share an envelope: `{ success: boolean, data?: T, error?: { code, message } }`.
- All bodies validated by Zod; validation failure → `422` with field details.
- Rate limit headers returned (`X-RateLimit-*`).

Zod schemas below define the **request contract**. TS DTO types are derived via `z.infer<typeof schema>`.

### 4.1 `POST /api/v1/auth/qr` — Get / generate QR
Generates a fresh QR string if the number is not yet linked.

- **Request body:** none.
- **Zod (response data):**
```typescript
const QrResponse = z.object({
  qr: z.string(),
  expiresAt: z.number().int(),
  state: z.enum(['qr_pending', 'connected']),
});
```
- **200** `{ success: true, data: { qr, expiresAt, state: 'qr_pending' } }`
- **409** if already connected: `{ success: false, error: { code: 'ALREADY_CONNECTED', ... } }`

### 4.2 `GET /api/v1/status` — Connection status
- **Request:** none.
- **Zod (response data):**
```typescript
const StatusResponse = z.object({
  state: z.enum(['disconnected','connecting','qr_pending','connected','logged_out']),
  linkedNumber: z.string().nullable(),
  outbox: z.object({
    pending: z.number().int(),
    failed: z.number().int(),
    dead: z.number().int(),
  }),
});
```
- **200** with the object above. This doubles as an observability endpoint.

### 4.3 `POST /api/v1/messages/send-text`
- **Zod (request):**
```typescript
const SendTextRequest = z.object({
  to: z.string().regex(/^\d{7,15}$/, 'E.164 digits only, no + or spaces'),
  text: z.string().min(1).max(4096),
});
```
- **202** `{ success: true, data: { messageId, timestamp } }` (accepted for send)
- **409** if `state !== 'connected'`: `{ code: 'NOT_CONNECTED' }`
- **422** on validation failure.

### 4.4 `POST /api/v1/messages/send-media`
Accepts either a remote URL or base64. Enforce a max size ceiling (config, default 16MB) and a MIME allowlist.

- **Zod (request):**
```typescript
const SendMediaRequest = z.object({
  to: z.string().regex(/^\d{7,15}$/),
  media: z.union([
    z.object({ url: z.string().url() }),
    z.object({ base64: z.string().min(1) }),
  ]),
  mimeType: z.enum([
    'image/jpeg','image/png','image/webp',
    'video/mp4','audio/mpeg','audio/ogg',
    'application/pdf',
  ]),
  fileName: z.string().max(255).optional(),
  caption: z.string().max(1024).optional(),
});
```
- **202** `{ success: true, data: { messageId, timestamp } }`
- **413** if media exceeds size ceiling: `{ code: 'MEDIA_TOO_LARGE' }`
- **422** on validation failure.

### 4.5 `POST /api/v1/webhooks/config` — Setup buyer webhook
- **Zod (request):**
```typescript
const WebhookConfigRequest = z.object({
  targetUrl: z.string().url().startsWith('https://', 'HTTPS required'),
  secret: z.string().min(16).max(128),
  subscribedEvents: z.array(
    z.enum(['message.inbound','message.status'])
  ).min(1),
  isActive: z.boolean().default(true),
});
```
- **200** `{ success: true, data: { id, targetUrl, subscribedEvents, isActive } }`
- Note: `secret` is write-only; never returned in any GET.

### 4.6 Webhook payload delivered to the buyer
Every outbound webhook POST includes:
- Header `X-Webhook-Signature: sha256=<hex>` = HMAC-SHA256 of the raw body using the stored `secret`.
- Header `X-Webhook-Id: <outbox.id>` = idempotency key (buyer dedups on this).
- Body:
```typescript
const WebhookDeliveryBody = z.object({
  id: z.string(),
  event: z.enum(['message.inbound','message.status']),
  timestamp: z.number().int(),
  data: z.record(z.unknown()),
});
```

---

## 5. Outbox Worker Logic

A single, in-process interval worker (default tick: 2s, config-driven). Runs inside the same Node container as the API for v1 simplicity. Designed so it can later be split into a dedicated process (Pro) without contract changes.

### 5.1 Claim algorithm (per tick)
1. Compute `now = Date.now()`.
2. **Atomically claim** a batch (default 20) of eligible rows in a single SQLite transaction:
   - eligibility: `status = 'pending' AND next_retry_at <= now`.
   - claim = `UPDATE ... SET status='processing', locked_at=now WHERE id IN (subquery LIMIT batch)`.
   - `better-sqlite3` is synchronous and the write is serialized under WAL — this UPDATE-then-read pattern in one transaction prevents two ticks from grabbing the same row.
3. Read back the claimed rows (`status='processing' AND locked_at=now`).

### 5.2 Delivery (per claimed row)
1. Load active `webhook_config` for the session; if none/inactive → mark row `dead` (nothing to deliver to) with an `error_log` note.
2. Build the signed payload (§4.6) and call `IWebhookDispatcher.deliver()`.
3. **On success** (2xx): `status='sent'`, `sent_at=now`, clear `locked_at`.
4. **On failure** (non-2xx, timeout, network error):
   - `retry_count += 1`.
   - If `retry_count >= max_retries` → `status='dead'`, write `error_log`.
   - Else → compute `next_retry_at` via backoff (§5.3), set `status='pending'`, clear `locked_at`, write `error_log`.

### 5.3 Exponential backoff with jitter
```
delay = min( base * 2^retry_count , maxDelay ) + random_jitter
next_retry_at = now + delay
```
- `base` = 5s (config), `maxDelay` = 1h (config).
- Jitter = uniform random in `[0, base]` to avoid thundering-herd retries.
- Example progression (no jitter): 5s → 10s → 20s → 40s → 80s → 160s → 320s → 640s → dead.

### 5.4 Concurrency & crash safety
- **Single-writer model:** SQLite WAL serializes writes; the claim transaction is the only place `status` moves to `processing`. No two ticks can double-send a row.
- **Stuck-row recovery:** on worker boot, reset any rows stuck in `processing` (from a crash mid-delivery) back to `pending` with `next_retry_at = now` if `locked_at` is older than a `stuckThreshold` (default 60s). This guarantees at-least-once delivery across restarts.
- **At-least-once semantics:** because a crash can happen after a successful POST but before the DB marks `sent`, the buyer may occasionally receive a duplicate. This is why every delivery carries `X-Webhook-Id` — the buyer dedups on it. This contract is documented for buyers.
- **Housekeeping:** a low-frequency job deletes `sent` rows older than N days (config, default 7) to keep the DB small on cheap VPS.

### 5.5 Delivery guarantees summary
| Scenario | Behavior |
|----------|----------|
| Buyer server down 10 min | Events accumulate as `pending`, delivered when it recovers |
| Gateway process restart | `processing` rows recovered to `pending`; nothing lost |
| Buyer permanently unreachable | Rows reach `dead` after `max_retries`; visible in `/status` |
| Rare double-send after crash | Buyer dedups via `X-Webhook-Id` |

---

## 6. Docker Configuration Plan

### 6.1 Key principle — lean image, no browser
Because Baileys uses no headless browser, the image needs **no Chromium, no Puppeteer system libs**. The only native concern is `better-sqlite3`, which compiles a native addon and needs a toolchain at build time (not runtime).

### 6.2 Dockerfile strategy (multi-stage)
- **Stage 1 (builder):** `node:20-bookworm-slim` + `python3`, `make`, `g++` (to compile `better-sqlite3`). Install deps, `tsc` build to `dist/`, prune dev deps.
- **Stage 2 (runtime):** `node:20-bookworm-slim` only. Copy `dist/`, production `node_modules`, and `package.json`. No build toolchain → small final image.
- Run as a **non-root user** (`node`). CodeCanyon reviewers and security scanners flag root containers.
- `HEALTHCHECK` hitting `GET /health` (unauthenticated liveness) so orchestration can restart a dead container.
- Expose only the API port (default 3000).

### 6.3 `docker-compose.yml` strategy (v1)
- **Single service:** `gateway`. No Redis, no Postgres — consistent with the "light on cheap VPS" promise.
- **Named volume** mounted at the SQLite data dir (e.g. `/app/data`) so the session + outbox **survive `docker compose down`**. This is the single most important line for restart-safety — losing this volume means re-scanning the QR.
- `.env` mapped via `env_file`; container **fails fast at boot** if required vars are missing (validated by a Zod env schema).
- Restart policy `unless-stopped`.
- Documented (commented-out) Redis service block as the **Pro upgrade path** — buyer sees exactly where scaling plugs in.

### 6.4 Environment variables (validated at boot)
| Var | Required | Default | Purpose |
|-----|----------|---------|---------|
| `PORT` | no | 3000 | API port |
| `DATA_DIR` | no | `/app/data` | SQLite location (must map to volume) |
| `WORKER_TICK_MS` | no | 2000 | Outbox poll interval |
| `WEBHOOK_MAX_RETRIES` | no | 8 | Retry ceiling |
| `MEDIA_MAX_BYTES` | no | 16777216 | Upload ceiling |
| `RATE_LIMIT_WRITE` | no | 30/min | Send-message budget |
| `RATE_LIMIT_READ` | no | 120/min | Status/read budget |
| `CORS_ORIGINS` | no | (none) | Comma-separated allowlist; never `*` by default |
| `LOG_LEVEL` | no | info | pino level |

### 6.5 PM2 alternative (documented, not primary)
For buyers on cPanel-style VPS without Docker: a documented `ecosystem.config.js` runs the compiled `dist/` under PM2 with the same `.env`. Same code, no Docker — covered in `docs/DEPLOYMENT.md`.

---

## 7. Recommended Directory Structure

**Chosen pattern: Layered Architecture** (not full Clean/Hexagonal). Rationale for CodeCanyon: a reviewer must audit the whole thing quickly. Layered gives an obvious top-to-bottom reading path (`route → controller → service → repository/provider`) without the ceremony of use-case/entity/port folders that make a small single-purpose product look over-abstracted. The interface boundaries from §2 still give us the decoupling needed for the Pro upgrade.

```
whatsapp-gateway/
├── docker/
│   ├── Dockerfile
│   └── docker-compose.yml
├── docs/
│   ├── README.md                 # quick start (docker compose up)
│   ├── DEPLOYMENT.md             # Docker + PM2 paths
│   ├── API.md                    # endpoint reference
│   ├── WEBHOOKS.md               # payload, signature, idempotency contract
│   └── postman/
│       └── whatsapp-gateway.postman_collection.json
├── src/
│   ├── main.ts                   # composition root: wires interfaces → impls, starts server + worker
│   ├── config/
│   │   ├── env.ts                # Zod-validated env (fail-fast)
│   │   └── constants.ts
│   ├── http/
│   │   ├── server.ts             # Fastify instance, plugins (cors, rate-limit)
│   │   ├── middleware/
│   │   │   ├── auth.ts           # X-API-Key verification + IP allowlist
│   │   │   └── error-handler.ts  # maps errors → response envelope
│   │   ├── routes/
│   │   │   ├── auth.routes.ts
│   │   │   ├── status.routes.ts
│   │   │   ├── messages.routes.ts
│   │   │   └── webhooks.routes.ts
│   │   └── controllers/
│   │       ├── auth.controller.ts
│   │       ├── status.controller.ts
│   │       ├── messages.controller.ts
│   │       └── webhooks.controller.ts
│   ├── schemas/                  # Zod contracts (single source for shape + types)
│   │   ├── message.schema.ts
│   │   ├── webhook.schema.ts
│   │   └── common.schema.ts
│   ├── services/                 # business logic (no framework, no DB driver)
│   │   ├── auth.service.ts
│   │   ├── message.service.ts
│   │   └── webhook.service.ts
│   ├── providers/                # IWhatsAppProvider implementations
│   │   ├── whatsapp.provider.ts  # interface
│   │   └── baileys/
│   │       ├── baileys.provider.ts
│   │       └── event-mapper.ts   # Baileys events → NormalizedWaEvent
│   ├── repositories/             # ISessionRepository + data access
│   │   ├── session.repository.ts
│   │   ├── apikey.repository.ts
│   │   ├── webhook-config.repository.ts
│   │   └── outbox.repository.ts
│   ├── webhooks/                 # IWebhookDispatcher + outbox engine
│   │   ├── dispatcher.ts         # interface
│   │   ├── http-dispatcher.ts    # v1 HTTP impl
│   │   ├── outbox-writer.ts      # EventBus → outbox rows
│   │   └── outbox-worker.ts      # claim/deliver/backoff loop (§5)
│   ├── db/
│   │   ├── connection.ts         # better-sqlite3, WAL pragmas
│   │   └── migrations/
│   │       └── 001_init.sql
│   ├── events/
│   │   └── event-bus.ts          # in-process EventEmitter
│   └── lib/
│       ├── logger.ts             # pino
│       ├── crypto.ts             # api-key hashing, HMAC signing
│       └── errors.ts             # typed AppError classes
├── tests/
│   ├── unit/
│   └── integration/
├── .env.example
├── .dockerignore
├── .eslintrc.cjs
├── .prettierrc
├── ecosystem.config.js           # PM2 alternative
├── tsconfig.json
└── package.json
```

### 7.1 Layer rules (enforced by review + lint boundaries)
- **Controllers** never touch the DB or Baileys directly — only services.
- **Services** depend on **interfaces** (`IWhatsAppProvider`, repositories, `IWebhookDispatcher`), never concrete classes.
- **`main.ts` is the only place** that instantiates concrete implementations and injects them. Swapping SQLite→Redis or Baileys→another engine is a change in this one file.
- **Zod schemas** are imported by both controllers (validation) and services (types) — one definition, no drift.

---

## 8. Security Checklist (CodeCanyon Automated Scanner + Review)

| Requirement | How it's satisfied |
|-------------|--------------------|
| No hardcoded secrets | All secrets via env; `.env.example` has placeholders only |
| No `eval` / dynamic code exec | Lint rule bans it; none in codebase |
| Input validation everywhere | Zod on every endpoint; fail → 422 |
| Injection safety | `better-sqlite3` prepared statements only; no string-built SQL |
| Auth on all data endpoints | `X-API-Key` middleware; keys hashed at rest |
| Brute-force / spam protection | Per-key sliding-window rate limit (read/write split) + broadcast jitter |
| Number-ban protection (buyer) | Send throttling + jitter; documented anti-spam guidance |
| CORS locked | Allowlist only; never `*` by default |
| Non-root container | `USER node` in Dockerfile |
| Secrets never logged | pino redaction on `authorization`, `x-api-key`, `secret` |
| Fail-fast config | Zod env validation aborts boot on missing/invalid vars |
| Legal disclaimer | README states: unofficial (Baileys), not WhatsApp Business API, ban risk if misused for spam |

---

## 9. Out of Scope for v1 (Reserved for Pro)
- Multi-number / multi-session management + dashboard.
- Redis/BullMQ webhook queue adapter.
- Postgres storage adapter.
- Group management, reactions, presence beyond basic status.

These are intentionally excluded to keep the v1 listing focused and reviewable. The interface boundaries in §2 ensure each can be added as an adapter without core rewrites.

---

## 10. Open Questions to Resolve Before Coding
1. HTTP framework: this doc assumes **Fastify**. Confirm, or prefer Express (more familiar to some buyers but heavier)?
2. Media input: do we support **both** remote URL and base64, or restrict to one to reduce attack surface / doc complexity?
3. Do we want a minimal built-in **QR web page** (a single `/qr` HTML view to scan without extra tooling), or keep it pure-API and let the buyer render the QR string themselves?
