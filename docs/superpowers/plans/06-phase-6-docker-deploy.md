# 06 — Phase 6: Docker, Deployment, Docs & Security Audit

**Depends on:** Phase 5 (a bootable app). **Enables:** CodeCanyon submission.

**Objective:** Package for painless self-hosting, document for buyers, and pass the security checklist that Envato's automated scanner + human reviewer apply. Lean image, **no browser**.

## Files

| Action | Path | Responsibility |
|--------|------|----------------|
| Create | `docker/Dockerfile` | multi-stage, lean runtime, non-root, healthcheck |
| Create | `docker/docker-compose.yml` | single `gateway` service, named volume, env_file, commented Pro/Redis block |
| Create | `.dockerignore` | (verify from Phase 1) |
| Create | `ecosystem.config.js` | PM2 alternative for non-Docker VPS |
| Create | `docs/README.md` | quick start (`docker compose up`), disclaimer |
| Create | `docs/DEPLOYMENT.md` | Docker + PM2 paths, env reference, volume/backup notes |
| Create | `docs/API.md` | endpoint reference incl. `GET /auth/qr` |
| Create | `docs/WEBHOOKS.md` | payload, HMAC signature verification, `X-Webhook-Id` idempotency, retry/backoff/dead semantics |
| Create | `docs/postman/whatsapp-gateway.postman_collection.json` | ready-to-import collection |

## Dockerfile strategy (multi-stage)
- **builder:** `node:20-bookworm-slim` + `python3 make g++` (only to compile `better-sqlite3`). `install → tsc → prune dev deps`.
- **runtime:** `node:20-bookworm-slim`. Copy `dist/`, prod `node_modules`, `package.json`, `src/db/migrations`. **No browser libs.**
- `USER node` (non-root). `HEALTHCHECK` → `GET /health`. Expose only `PORT`. Entrypoint runs migrations then `node dist/main.js`.

## docker-compose.yml strategy
- One service `gateway`. **Named volume** at `DATA_DIR` (e.g. `/app/data`) so SQLite session + outbox **survive `docker compose down`** — losing this = re-scan QR. This is the single most important line.
- `env_file: .env`; container fails fast if required vars missing.
- `restart: unless-stopped`.
- Commented-out Redis service + note: "Pro upgrade — swap `HttpDispatcher` for a BullMQ dispatcher here."

## docs/WEBHOOKS.md must cover
- Exact delivery payload shape (`WebhookDeliveryBody`).
- How to verify `X-Webhook-Signature` (HMAC-SHA256 of raw body with the configured secret) — with a language-agnostic description.
- `X-Webhook-Id` idempotency: buyers must dedup, because delivery is **at-least-once**.
- Retry schedule (5 attempts, exponential backoff) and what `dead` means; how to see counts via `/status`.

## Security audit (must all pass)
- [ ] No hardcoded secrets anywhere; `.env.example` placeholders only.
- [ ] No `eval` / `Function()` / dynamic `require`.
- [ ] All endpoints validate input (Zod); failures → 422.
- [ ] SQL uses prepared statements only.
- [ ] API keys hashed at rest; plaintext shown once.
- [ ] Rate limiting active (read/write split).
- [ ] CORS allowlist only; never `*`.
- [ ] Container runs as non-root.
- [ ] Logs redact `authorization`, `x-api-key`, `secret`, `creds_json`.
- [ ] Env validated at boot (fail-fast).
- [ ] README carries the legal disclaimer: unofficial (Baileys), not WhatsApp Business API, ban risk if misused for spam.

## Tasks
- [ ] **6.1** Write `Dockerfile` (multi-stage, non-root, healthcheck). Build locally; confirm final image has no Chromium and starts. Commit.
- [ ] **6.2** Write `docker-compose.yml` (named volume, env_file, restart, commented Redis). Verify session survives `down`→`up`. Commit.
- [ ] **6.3** Write `ecosystem.config.js` (PM2). Commit.
- [ ] **6.4** Write `docs/README.md`, `DEPLOYMENT.md`, `API.md`, `WEBHOOKS.md`. Commit.
- [ ] **6.5** Build + export the Postman collection covering all endpoints. Commit.
- [ ] **6.6** Run the security audit checklist top to bottom; fix any finding. Commit.

## Exit Criteria
`docker compose up` yields a running gateway; QR scannable at `/auth/qr`; session + outbox persist across `down`→`up`; docs complete; every security item checked. Ready for CodeCanyon submission.
