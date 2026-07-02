# 01 — Phase 1: Project Foundation & Environment

**Depends on:** nothing. **Enables:** all later phases.

**Objective:** Stand up the toolchain, validated config, the SQLite connection (WAL), the full schema migration, shared utilities, and the in-process event bus. No business logic, no Baileys, no HTTP yet.

## Files

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `package.json` | scripts + locked deps |
| Create | `tsconfig.json` | strict compiler config |
| Create | `.eslintrc.cjs`, `.prettierrc` | lint/format |
| Create | `.dockerignore`, `.gitignore` | exclusions |
| Create | `.env.example` | documented env template |
| Create | `src/config/env.ts` | Zod-validated env, fail-fast |
| Create | `src/config/constants.ts` | static constants (retry ceiling, MIME allowlist, budgets) |
| Create | `src/db/connection.ts` | `better-sqlite3` singleton + WAL pragmas |
| Create | `src/db/migrations/001_init.sql` | full schema (4 tables + indexes) |
| Create | `src/db/migrate.ts` | applies migrations in filename order |
| Create | `src/lib/logger.ts` | pino + secret redaction |
| Create | `src/lib/errors.ts` | typed `AppError` hierarchy |
| Create | `src/lib/crypto.ts` | API-key hashing + HMAC signing helpers |
| Create | `src/events/event-bus.ts` | typed in-process EventEmitter |
| Test | `tests/unit/env.test.ts`, `tests/unit/crypto.test.ts` | config + crypto |

## Locked dependencies

Runtime: `fastify`, `@fastify/cors`, `@fastify/rate-limit`, `@whiskeysockets/baileys`, `better-sqlite3`, `zod`, `pino`, `qrcode`, `uuid`.
Dev: `typescript`, `tsx`, `vitest`, `eslint`, `@typescript-eslint/*`, `prettier`, `@types/better-sqlite3`, `@types/uuid`, `pino-pretty`.

> Guard: none of these transitively require Puppeteer/Chromium. If an install pulls a browser, stop and investigate.

## Environment schema (`src/config/env.ts`)

Validated at boot with Zod; missing/invalid → process exits with a clear message.

| Var | Type | Default | Notes |
|-----|------|---------|-------|
| `PORT` | number | 3000 | |
| `DATA_DIR` | string | `/app/data` | must map to a Docker volume |
| `WORKER_TICK_MS` | number | 2000 | outbox poll interval |
| `WEBHOOK_MAX_RETRIES` | number | 5 | retry ceiling |
| `WEBHOOK_BASE_DELAY_MS` | number | 5000 | backoff base |
| `WEBHOOK_MAX_DELAY_MS` | number | 3600000 | backoff cap (1h) |
| `MEDIA_MAX_BYTES` | number | 16777216 | 16 MB upload ceiling |
| `RATE_LIMIT_WRITE` | number | 30 | per minute per key |
| `RATE_LIMIT_READ` | number | 120 | per minute per key |
| `CORS_ORIGINS` | string | `''` | comma-separated allowlist; empty = none |
| `LOG_LEVEL` | enum | `info` | pino level |

## Database schema — `001_init.sql`

```sql
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS whatsapp_sessions (
  session_id       TEXT PRIMARY KEY,
  creds_json       TEXT NOT NULL,
  keys_json        TEXT,
  connection_state TEXT NOT NULL DEFAULT 'disconnected',
  linked_number    TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS api_keys (
  id           TEXT PRIMARY KEY,
  key_hash     TEXT NOT NULL UNIQUE,
  label        TEXT,
  ip_allowlist TEXT,                 -- JSON array or NULL
  is_active    INTEGER NOT NULL DEFAULT 1,
  last_used_at INTEGER,
  created_at   INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_config (
  id                TEXT PRIMARY KEY,
  session_id        TEXT NOT NULL REFERENCES whatsapp_sessions(session_id),
  target_url        TEXT NOT NULL,
  secret            TEXT NOT NULL,
  subscribed_events TEXT NOT NULL,   -- JSON array
  is_active         INTEGER NOT NULL DEFAULT 1,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS webhook_outbox (
  id            TEXT PRIMARY KEY,    -- also the idempotency key
  session_id    TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  payload_json  TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending',  -- pending|processing|sent|dead
  retry_count   INTEGER NOT NULL DEFAULT 0,
  max_retries   INTEGER NOT NULL DEFAULT 5,
  next_retry_at INTEGER NOT NULL,
  locked_at     INTEGER,
  error_log     TEXT,
  created_at    INTEGER NOT NULL,
  sent_at       INTEGER
);

CREATE INDEX IF NOT EXISTS idx_outbox_claim   ON webhook_outbox(status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_outbox_created ON webhook_outbox(created_at);
```

## Tasks

- [ ] **1.1** Init `package.json` with scripts from `CLAUDE.md` and locked deps. Commit.
- [ ] **1.2** Add `tsconfig.json` (strict + `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitOverride`), ESLint, Prettier, ignores. Commit.
- [ ] **1.3** Write `src/config/env.ts` (Zod). **Test first:** invalid env throws; valid env parses with defaults. Commit.
- [ ] **1.4** Write `src/config/constants.ts` (retry ceiling, MIME allowlist, event names). Commit.
- [ ] **1.5** Write `src/db/connection.ts` — open DB at `DATA_DIR/gateway.db`, set WAL + FK pragmas, export singleton. Commit.
- [ ] **1.6** Add `001_init.sql` + `src/db/migrate.ts`. Run `bun run migrate` against a temp DB; assert 4 tables + 2 indexes exist. Commit.
- [ ] **1.7** Write `src/lib/logger.ts` (pino, redact secrets), `src/lib/errors.ts` (`AppError`, `ValidationError`, `NotConnectedError`, `NotFoundError` with `httpStatus` + `code`). Commit.
- [ ] **1.8** Write `src/lib/crypto.ts` — `hashApiKey`, `verifyApiKey`, `signHmac`. **Test:** hash is stable, verify matches, HMAC deterministic. Commit.
- [ ] **1.9** Write `src/events/event-bus.ts` — typed emitter keyed on `NormalizedWaEvent['type']`. Commit.

## Exit Criteria
`bun run migrate` produces a DB with all 4 tables + both indexes; `bun run typecheck`, `lint`, `test` all green; env validation aborts boot on missing required vars.
