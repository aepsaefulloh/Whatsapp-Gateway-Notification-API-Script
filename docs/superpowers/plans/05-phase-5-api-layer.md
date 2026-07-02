# 05 — Phase 5: Fastify API Layer & Composition Root

**Depends on:** Phases 2, 3, 4. **Enables:** Phase 6.

**Objective:** Expose the system over HTTP — Zod-validated endpoints, API-key auth, split rate limits, the minimalist `GET /auth/qr` HTML page, and `main.ts` that wires every concrete implementation together and starts the server + worker.

## Files

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `src/schemas/common.schema.ts` | response envelope, shared primitives (E.164 phone) |
| Create | `src/schemas/message.schema.ts` | `SendTextRequest`, `SendMediaRequest` |
| Create | `src/schemas/webhook.schema.ts` | `WebhookConfigRequest`, `WebhookDeliveryBody` |
| Create | `src/services/auth.service.ts` | API-key verify; QR issuance orchestration |
| Create | `src/services/message.service.ts` | media size/MIME guard, Base64 decode, JID normalize, calls provider |
| Create | `src/services/webhook.service.ts` | validate + persist webhook config |
| Create | `src/http/middleware/auth.ts` | `X-API-Key` check + IP allowlist + touch `last_used_at` |
| Create | `src/http/middleware/error-handler.ts` | map `AppError`/Zod → envelope + status |
| Create | `src/http/controllers/auth.controller.ts` | QR (JSON) + status |
| Create | `src/http/controllers/status.controller.ts` | `/api/v1/status` |
| Create | `src/http/controllers/messages.controller.ts` | send-text, send-media |
| Create | `src/http/controllers/webhooks.controller.ts` | webhook config |
| Create | `src/http/routes/auth.routes.ts` | `POST /api/v1/auth/qr` (JSON) |
| Create | `src/http/routes/qr-view.routes.ts` | `GET /auth/qr` (HTML page) |
| Create | `src/http/routes/status.routes.ts` | `GET /api/v1/status` |
| Create | `src/http/routes/messages.routes.ts` | send endpoints |
| Create | `src/http/routes/webhooks.routes.ts` | config endpoint |
| Create | `src/http/routes/health.routes.ts` | `GET /health` (unauthenticated) |
| Create | `src/http/server.ts` | Fastify instance, CORS allowlist, rate-limit, route registration |
| Create | `src/main.ts` | **composition root** — instantiate + inject + start |
| Test | `tests/integration/api.messages.test.ts` | 202 happy path, 422 invalid, 401 no key, 409 not connected, 413 oversize |
| Test | `tests/integration/api.webhooks.test.ts` | config persists; secret never returned |
| Test | `tests/integration/api.qr-view.test.ts` | HTML served, no auth required, renders QR/connected states |

## API contracts (Zod)

```typescript
// common.schema.ts
export const E164 = z.string().regex(/^\d{7,15}$/, 'digits only, no + or spaces');

// message.schema.ts
export const SendTextRequest = z.object({
  to: E164,
  text: z.string().min(1).max(4096),
});

export const SendMediaRequest = z.object({
  to: E164,
  media: z.union([
    z.object({ url: z.string().url() }),
    z.object({ base64: z.string().min(1) }),
  ]),
  mimeType: z.enum([
    'image/jpeg','image/png','image/webp',
    'video/mp4','audio/mpeg','audio/ogg','application/pdf',
  ]),
  fileName: z.string().max(255).optional(),
  caption: z.string().max(1024).optional(),
});

// webhook.schema.ts
export const WebhookConfigRequest = z.object({
  targetUrl: z.string().url().startsWith('https://', 'HTTPS required'),
  secret: z.string().min(16).max(128),
  subscribedEvents: z.array(z.enum(['message.inbound','message.status'])).min(1),
  isActive: z.boolean().default(true),
});

export const WebhookDeliveryBody = z.object({
  id: z.string(),
  event: z.enum(['message.inbound','message.status']),
  timestamp: z.number().int(),
  data: z.record(z.unknown()),
});
```

## Endpoints

| Method | Path | Auth | Success | Notes |
|--------|------|------|---------|-------|
| POST | `/api/v1/auth/qr` | key | 200 `{qr,expiresAt,state}` / 409 if connected | JSON for programmatic linking |
| GET | `/auth/qr` | **none** | 200 `text/html` | minimalist page; polls status; for reviewers/humans |
| GET | `/api/v1/status` | key | 200 `{state,linkedNumber,outbox:{pending,dead}}` | observability |
| POST | `/api/v1/messages/send-text` | key | 202 `{messageId,timestamp}` | 409 if not connected |
| POST | `/api/v1/messages/send-media` | key | 202 `{messageId,timestamp}` | 413 if oversize; URL or Base64 |
| POST | `/api/v1/webhooks/config` | key | 200 `{id,targetUrl,subscribedEvents,isActive}` | `secret` write-only |
| GET | `/health` | none | 200 `{status:'ok'}` | Docker healthcheck |

## `GET /auth/qr` HTML page
- Server-rendered minimalist page (single self-contained HTML string; inline CSS; a tiny inline script). No external CDN, no build step, **no browser automation** — it's just a page a human opens.
- On load, calls `POST /api/v1/auth/qr` (or a small unauthenticated view-only status shim) and renders the QR using the `qrcode` lib output; polls connection state every few seconds; shows "Connected as <number>" once linked.
- Purpose: lets an Envato reviewer link a number in seconds without Postman. Keep it dependency-free and clean.

## `message.service.ts` guards
- If `media.base64`: decode to `Buffer`; reject if decoded size > `MEDIA_MAX_BYTES` → `413`.
- If `media.url`: pass through as `{ url }` (provider streams it).
- Validate `mimeType` ∈ allowlist (already enforced by Zod; service is the second gate).
- Normalize `to` (E.164 digits) → WhatsApp JID.
- Require `provider.getConnectionState() === 'connected'` else `409`.

## Composition root (`main.ts`)
Order: load+validate env → open DB (WAL) → run pending migrations → instantiate repositories → instantiate `BaileysProvider` (inject session repo) → instantiate `HttpDispatcher` → instantiate `OutboxWriter` (subscribe to bus) → instantiate services (inject repos+provider) → build Fastify server (inject services) → `provider.connect()` → start `OutboxWorker` loop → `server.listen`. Graceful shutdown flushes creds and stops the worker.

## Tasks
- [ ] **5.1** Write the three schema files. `typecheck`. Commit.
- [ ] **5.2** Write `error-handler.ts` + `auth.ts` middleware. **Test:** missing/invalid key → 401; disallowed IP → 403. Commit.
- [ ] **5.3** Write `message.service.ts` (guards above). **Test:** oversize base64 → error; not-connected → error; url passthrough shape. Commit.
- [ ] **5.4** Write `auth.service.ts` + `webhook.service.ts`. **Test:** config persists; secret write-only. Commit.
- [ ] **5.5** Write controllers + routes for status, messages, webhooks, auth(JSON), health. Commit.
- [ ] **5.6** Write `qr-view.routes.ts` HTML page. **Test:** served at `/auth/qr`, `text/html`, no auth, contains QR container + poll script. Commit.
- [ ] **5.7** Write `server.ts` (CORS allowlist, `@fastify/rate-limit` split read/write, register all routes + error handler). Commit.
- [ ] **5.8** Write `main.ts` composition root + graceful shutdown. **Test (integration):** boot app in-memory, run the full endpoint suite. Commit.

## Exit Criteria
All five JSON endpoints + `/auth/qr` HTML + `/health` behave per contract; validation → 422, auth → 401/403, rate limit → 429, not-connected → 409, oversize → 413; app boots end-to-end via `main.ts`; `typecheck`/`lint`/`test` green.
