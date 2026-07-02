# CLAUDE.md

> Project instructions for Claude / agentic workers. Read this before touching any file.

## Project

**Self-Hosted WhatsApp Gateway & Notification API** — a single-number WhatsApp gateway with reliable webhook delivery, packaged for CodeCanyon (Envato Market). Source of truth: `docs/superpowers/specs/2026-07-02-whatsapp-gateway-design.md`. Phase plans: `docs/superpowers/plans/`.

## Locked Architectural Decisions (do NOT deviate)

1. **Core engine:** `@whiskeysockets/baileys` only. **No Puppeteer, no Chromium, no headless browser** — Baileys speaks the WhatsApp Web WebSocket protocol directly. Any dependency pulling in a browser is a bug.
2. **Backend:** Fastify + TypeScript in **strict mode**. Zod validates every request and every response contract.
3. **Database:** SQLite via `better-sqlite3` in **WAL mode**. Sessions are stored atomically in tables — **never** as loose JSON files on disk.
4. **Reliability:** Webhook **Outbox Pattern** in SQLite + a continuous background worker. Exponential backoff, **max 5 attempts**, then `dead`. **No Redis** in V1.
5. **Scope (V1):** Single number. API-key protection on all data endpoints. Endpoints for text and media (Remote URL **and** Base64). `GET /auth/qr` renders a **minimalist HTML page** for linking + Envato reviewer convenience.

## Commands

```bash
# Install
bun install                 # (or: npm install)

# Development
bun run dev                 # tsx watch on src/main.ts, hot-reload

# Build
bun run build               # tsc -> dist/  (strict, no emit on error)
bun run typecheck           # tsc --noEmit, fast type gate

# Lint & format
bun run lint                # eslint . --max-warnings 0
bun run lint:fix            # eslint . --fix
bun run format              # prettier --write .
bun run format:check        # prettier --check .

# Database
bun run migrate             # apply src/db/migrations/*.sql in order

# Test
bun run test                # vitest run
bun run test:watch          # vitest

# Start (production)
bun run start               # node dist/main.js

# Docker
docker compose -f docker/docker-compose.yml up -d --build
docker compose -f docker/docker-compose.yml down     # data volume persists
```

> `package.json` scripts must match the names above exactly — the phase plans and docs reference them.

## Code Style Rules (this stack)

### TypeScript
- `tsconfig.json`: `"strict": true`, `"noUncheckedIndexedAccess": true`, `"noImplicitOverride": true`, `"exactOptionalPropertyTypes": true`. No `any` — use `unknown` and narrow.
- No non-null assertions (`!`) except in tests. Prefer explicit narrowing.
- Every exported function/class has an explicit return type.
- Use `type` for unions/aliases, `interface` for object contracts that may be implemented.

### Zod & validation
- One Zod schema per request/response shape. **Types are derived** via `z.infer<typeof Schema>` — never hand-write a duplicate `interface` for a validated shape.
- Schemas live in `src/schemas/`. Controllers import them for validation; services import the inferred types.
- Validation failures return HTTP `422` with field-level detail via the shared error handler. Never `try/catch` a parse and swallow it.

### Fastify
- Controllers never access the DB or Baileys directly — only services.
- Register CORS with an explicit allowlist. **Never** `origin: '*'` by default.
- `@fastify/rate-limit`: separate budgets for read vs write routes.
- One `/health` route, unauthenticated, for Docker `HEALTHCHECK`.

### Database (better-sqlite3)
- **Prepared statements only.** Never build SQL by string concatenation with user input.
- Set `PRAGMA journal_mode=WAL;` and `PRAGMA foreign_keys=ON;` once at connection open.
- All timestamps are epoch-milliseconds `INTEGER`. No `DATETIME`/TZ ambiguity.
- Schema changes go through a new numbered file in `src/db/migrations/`. Never edit an applied migration.

### Baileys
- The engine is used **only** inside `src/providers/baileys/`, behind `IWhatsAppProvider`. No other module imports `@whiskeysockets/baileys`.
- Auth state is backed by `ISessionRepository` (SQLite) — do not use the demo `useMultiFileAuthState`.
- Reconnect logic must be idempotent with exponential backoff.

### Architecture boundaries
- Dependency direction: `routes → controllers → services → {repositories | providers | dispatcher}`.
- Services depend on **interfaces**, never concrete classes.
- `src/main.ts` is the **only** composition root — the sole place concrete implementations are instantiated and injected.

### Security (non-negotiable — Envato scanner)
- No hardcoded secrets. All config via env, validated by a Zod schema at boot (fail-fast).
- No `eval`, no `Function()`, no dynamic `require`.
- API keys are hashed (SHA-256) at rest; plaintext shown once at creation.
- Webhook payloads signed with HMAC-SHA256 using the buyer's stored secret.
- pino logger redacts `authorization`, `x-api-key`, `secret`, `creds_json`.
- Run container as non-root (`USER node`).

### Commits
- Conventional commits: `feat:`, `fix:`, `docs:`, `chore:`, `test:`, `refactor:`.
- Small, frequent commits. One logical change per commit. Keep the tree green (`typecheck` + `lint` + `test` pass).

## Workflow
- Work phase-by-phase per `docs/superpowers/plans/`. Do not jump ahead.
- TDD where practical: failing test → minimal impl → green → commit.
- Do not introduce dependencies outside the locked stack without explicit approval.
