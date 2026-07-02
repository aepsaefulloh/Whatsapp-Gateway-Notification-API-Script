# Deployment Guide

## Option A — Docker Compose (recommended)

### Prerequisites
- Docker 24+ and Docker Compose v2

### Steps

```bash
cp .env.example .env
# Edit .env (see Environment Reference below)

docker compose -f docker/docker-compose.yml up -d --build
```

The gateway starts, runs migrations, and connects to WhatsApp.  
Open `http://<your-host>:3000/auth/qr` and scan the QR code.

### Persistent storage

Session and outbox data live in the `gateway_data` Docker named volume mounted at `/app/data`.

```bash
# Data survives restarts and compose down
docker compose -f docker/docker-compose.yml down   # volume NOT removed
docker compose -f docker/docker-compose.yml up -d  # session still intact

# To fully wipe (forces re-scan):
docker compose -f docker/docker-compose.yml down -v
```

### Backup

```bash
# Copy SQLite file off the container
docker cp $(docker compose -f docker/docker-compose.yml ps -q gateway):/app/data/gateway.db ./backup.db
```

### Update

```bash
docker compose -f docker/docker-compose.yml pull
docker compose -f docker/docker-compose.yml up -d --build
```

---

## Option B — PM2 on bare VPS

### Prerequisites
- Node.js 20 LTS
- PM2 (`npm i -g pm2`)
- Bun (for building — `curl -fsSL https://bun.sh/install | bash`)

### Steps

```bash
bun install
bun run build
cp .env.example .env
# Edit .env

# Load env and start
node --env-file=.env node_modules/.bin/pm2 start ecosystem.config.js
pm2 save
pm2 startup   # follow the printed command to survive reboots
```

---

## Environment Reference

| Variable | Default | Description |
|----------|---------|-------------|
| `PORT` | `3000` | HTTP port |
| `DATA_DIR` | `/app/data` | SQLite storage directory |
| `WORKER_TICK_MS` | `2000` | Outbox worker poll interval (ms) |
| `WEBHOOK_MAX_RETRIES` | `5` | Max delivery attempts before `dead` |
| `WEBHOOK_BASE_DELAY_MS` | `5000` | Base backoff delay (ms) |
| `WEBHOOK_MAX_DELAY_MS` | `3600000` | Max backoff cap (ms) |
| `MEDIA_MAX_BYTES` | `16777216` | Max media size (bytes) — 16 MB |
| `RATE_LIMIT_WRITE` | `30` | Write endpoint requests per minute |
| `RATE_LIMIT_READ` | `120` | Read endpoint requests per minute |
| `CORS_ORIGINS` | _(empty)_ | Comma-separated allowed origins; empty = CORS disabled |
| `LOG_LEVEL` | `info` | pino log level |
