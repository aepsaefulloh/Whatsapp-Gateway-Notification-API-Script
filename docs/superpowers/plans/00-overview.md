# 00 — Project Overview & Roadmap Index

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement each phase task-by-task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Ship a self-hosted, single-number WhatsApp Gateway with reliable webhook delivery, packaged for CodeCanyon.

**Architecture:** Layered (route → controller → service → repository/provider/dispatcher). Heavy subsystems sit behind interfaces so V1 (SQLite/HTTP) can be swapped for a future Pro tier (Redis/multi-session) by changing only the composition root.

**Tech Stack:** Node 20 LTS · TypeScript strict · Fastify · Zod · `@whiskeysockets/baileys` · `better-sqlite3` (WAL) · pino · Docker.

---

## Locked Decisions

| # | Decision |
|---|----------|
| 1 | Baileys only — **no Puppeteer / headless browser** |
| 2 | Fastify + TS strict + Zod (request **and** response) |
| 3 | SQLite via `better-sqlite3`, WAL mode, **atomic table storage — no loose JSON files** |
| 4 | Webhook Outbox Pattern + background worker, exponential backoff, **max 5 attempts**, **no Redis** |
| 5 | Single-number V1 · API-key auth · text + media (URL & Base64) · `GET /auth/qr` HTML page |

## Phase Index

| Phase | File | Produces | Depends on |
|-------|------|----------|-----------|
| 1 | `01-phase-1-foundation.md` | tooling, config, DB connection, migrations, shared lib, event bus | — |
| 2 | `02-phase-2-data-layer.md` | interfaces + all repositories | 1 |
| 3 | `03-phase-3-baileys-provider.md` | `BaileysProvider` + event mapper | 2 |
| 4 | `04-phase-4-outbox-engine.md` | HTTP dispatcher, outbox writer, worker | 2 |
| 5 | `05-phase-5-api-layer.md` | schemas, services, middleware, controllers, routes, QR HTML page, composition root | 2, 3, 4 |
| 6 | `06-phase-6-docker-deploy.md` | Dockerfile, compose, PM2, docs, security audit | 5 |

## Dependency Graph

```
                ┌──────────────┐
                │ 1 Foundation │
                └──────┬───────┘
                       ▼
                ┌──────────────┐
                │ 2 Data Layer │
                │ (interfaces  │
                │  + repos)    │
                └──┬────────┬──┘
          ┌────────┘        └────────┐
          ▼                          ▼
 ┌──────────────────┐      ┌──────────────────┐
 │ 3 Baileys Provider│     │ 4 Outbox Engine  │   (3 and 4 are parallelizable)
 └────────┬─────────┘      └─────────┬────────┘
          └───────────┬──────────────┘
                      ▼
             ┌──────────────────┐
             │ 5 API Layer      │
             │ (+ main.ts wire) │
             └────────┬─────────┘
                      ▼
             ┌──────────────────┐
             │ 6 Docker/Deploy  │
             └──────────────────┘
```

## Global Conventions

- **Timestamps:** epoch-ms `INTEGER` everywhere.
- **Response envelope:** `{ success: boolean, data?: T, error?: { code, message, details? } }`.
- **Auth header:** `X-API-Key: <key>` on all data endpoints (not on `/health` or the `/auth/qr` HTML page).
- **Base path:** `/api/v1` for JSON endpoints. `/auth/qr` and `/health` are unversioned top-level routes.
- **Session id:** fixed `'default'` in V1 (column present for future multi-session).
- **Retry ceiling:** `max_retries = 5`.
- **Definition of done per phase:** `bun run typecheck && bun run lint && bun run test` all green, plus the phase's Exit Criteria met, plus a commit.

## Implementation Checklist

### Phase 1 — Foundation
- [x] `package.json` + `tsconfig.json` + `.eslintrc.cjs`
- [x] `src/config/env.ts` — Zod EnvSchema, `process.exit(1)` on invalid
- [x] `src/config/constants.ts` — `RETRY_CEILING`, `MIME_ALLOWLIST`, `WA_EVENT_TYPES`
- [x] `src/db/connection.ts` — better-sqlite3 singleton, WAL + foreign_keys
- [x] `src/db/migrations/001_init.sql` — 4 tables, 2 indexes
- [x] `src/db/migrate.ts` — numbered SQL runner, `_migrations` table
- [x] `src/lib/logger.ts` — pino with redaction
- [x] `src/lib/errors.ts` — `AppError` hierarchy
- [x] `src/lib/crypto.ts` — `hashApiKey`, `verifyApiKey`, `signHmac`
- [x] `src/events/event-bus.ts` — typed singleton EventEmitter
- [x] `src/providers/whatsapp.provider.ts` — `IWhatsAppProvider` interface

### Phase 2 — Data Layer
- [x] `src/repositories/session.repository.ts`
- [x] `src/repositories/apikey.repository.ts`
- [x] `src/repositories/webhook-config.repository.ts`
- [x] `src/repositories/outbox.repository.ts`
- [x] `src/webhooks/dispatcher.ts` — `IWebhookDispatcher` interface
- [x] `tests/integration/session.repository.test.ts`
- [x] `tests/integration/apikey.repository.test.ts`
- [x] `tests/integration/outbox.repository.test.ts`

### Phase 3 — Baileys Provider
- [x] `src/providers/baileys/event-mapper.ts`
- [x] `src/providers/baileys/auth-state.ts`
- [x] `src/providers/baileys/baileys.provider.ts`
- [x] `tests/unit/event-mapper.test.ts`

### Phase 4 — Outbox Engine
- [x] `src/webhooks/backoff.ts` — pure `calcNextRetry(retryCount, base, max)` + jitter
- [x] `src/webhooks/http-dispatcher.ts` — HMAC sign, `X-Webhook-Signature`, `X-Webhook-Id`, 10 s timeout, no internal retry
- [x] `src/webhooks/outbox-writer.ts` — event bus subscriber → insert `pending` row
- [x] `src/webhooks/outbox-worker.ts` — `recover → claim → deliver → settle` loop + housekeeping
- [x] `tests/unit/backoff.test.ts` — schedule correctness, jitter ∈ [0, base)
- [x] `tests/integration/outbox-worker.test.ts` — success / retry / dead / recover / no-double-send

### Phase 5 — API Layer
- [x] `src/schemas/common.schema.ts`, `message.schema.ts`, `webhook.schema.ts`
- [x] `src/services/auth.service.ts`, `message.service.ts`, `webhook.service.ts`
- [x] `src/http/middleware/auth.ts` — API key validation hook
- [x] `src/http/middleware/error-handler.ts` — shared Fastify error handler
- [x] `src/http/controllers/` — auth, status, messages, webhooks controllers
- [x] `src/http/routes/` — health, auth, status, messages, webhooks, qr-view routes
- [x] `src/http/server.ts` — Fastify instance, CORS, body limit, error handler, route registration
- [x] `src/main.ts` — composition root (DI wiring, server boot, graceful shutdown)
- [x] `tests/integration/api.messages.test.ts`, `api.webhooks.test.ts`, `api.qr-view.test.ts`

### Phase 6 — Docker & Deploy
- [x] `docker/Dockerfile` — multi-stage, non-root `USER node`
- [x] `docker/docker-compose.yml` — named volume, `HEALTHCHECK`, commented Redis block
- [x] `.dockerignore`
- [x] `ecosystem.config.js` — PM2 config
- [x] `docs/README.md`, `docs/DEPLOYMENT.md`, `docs/API.md`, `docs/WEBHOOKS.md`
- [x] `docs/postman/whatsapp-gateway.postman_collection.json`
- [x] Security audit passed — no eval, no hardcoded secrets, CORS allowlist, non-root container, log redaction, prepared statements, fail-fast env, rate limiting active

---

## What NOT to build in V1 (reserved for Pro)
Multi-number/session, Redis/BullMQ dispatcher, Postgres adapter, group management. Interfaces are shaped so these attach as adapters later without core rewrites.
