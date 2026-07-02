# WhatsApp Gateway — Self-Hosted Notification API

A single-number WhatsApp gateway with reliable webhook delivery and a clean REST API. Built on [@whiskeysockets/baileys](https://github.com/WhiskeySockets/Baileys) — no browser, no Chromium, no Puppeteer.

> **Legal disclaimer:** This product uses Baileys, an unofficial WhatsApp Web client. It is **not** affiliated with, endorsed by, or connected to WhatsApp Inc. or Meta Platforms. Use responsibly — spamming or bulk messaging may result in your WhatsApp account being banned. This tool is intended for legitimate personal or business notification use cases only.

---

## Quick Start (Docker)

```bash
# 1. Copy and fill in your environment
cp .env.example .env
# edit .env — set at least API_KEY_SECRET (any random string)

# 2. Start
docker compose -f docker/docker-compose.yml up -d --build

# 3. Link your WhatsApp number
# Open in browser (no auth required):
open http://localhost:3000/auth/qr
# Scan the QR in WhatsApp → Linked Devices → Link a Device

# 4. Create an API key
curl -s -X POST http://localhost:3000/api/v1/auth/qr \
  -H "Content-Type: application/json" | jq
```

See [DEPLOYMENT.md](DEPLOYMENT.md) for full setup, PM2 alternative, env reference, and backup notes.

## Features

- **Send text and media** (image, video, audio, PDF) via URL or Base64
- **Reliable webhook delivery** — Outbox Pattern with exponential backoff, max 5 retries, at-least-once guarantee
- **API key auth** with optional IP allowlist
- **QR linking page** at `GET /auth/qr` — no Postman required
- **SQLite WAL** — zero external dependencies, data survives restarts
- **Docker-first** — one command to run, named volume keeps session alive

## Endpoints

| Method | Path | Auth | Notes |
|--------|------|------|-------|
| `GET` | `/health` | — | Docker healthcheck |
| `GET` | `/auth/qr` | — | HTML QR linking page |
| `POST` | `/api/v1/auth/qr` | key | Get QR as JSON |
| `GET` | `/api/v1/status` | key | Connection + outbox counts |
| `POST` | `/api/v1/messages/send-text` | key | Send text message |
| `POST` | `/api/v1/messages/send-media` | key | Send image/video/audio/PDF |
| `POST` | `/api/v1/webhooks/config` | key | Configure webhook endpoint |

See [API.md](API.md) for full request/response contracts.
