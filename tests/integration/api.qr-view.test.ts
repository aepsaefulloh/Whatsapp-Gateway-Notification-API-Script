import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildServer } from '../../src/http/server.js';
import { SqliteApiKeyRepository } from '../../src/repositories/apikey.repository.js';
import { SqliteOutboxRepository } from '../../src/repositories/outbox.repository.js';
import { SqliteWebhookConfigRepository } from '../../src/repositories/webhook-config.repository.js';
import { AuthService } from '../../src/services/auth.service.js';
import { MessageService } from '../../src/services/message.service.js';
import { WebhookService } from '../../src/services/webhook.service.js';
import type { IWhatsAppProvider, ConnectionState, QrResult, SendResult } from '../../src/providers/whatsapp.provider.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SQL = readFileSync(join(__dirname, '../../src/db/migrations/001_init.sql'), 'utf8');

function makeDb(): Database.Database {
  const db = new Database(':memory:');
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  db.exec(SQL);
  db.prepare("INSERT OR IGNORE INTO whatsapp_sessions (session_id, created_at, updated_at) VALUES ('default', 0, 0)").run();
  return db;
}

function makeProvider(state: ConnectionState, qr?: string): IWhatsAppProvider {
  return {
    connect: async () => undefined,
    disconnect: async () => undefined,
    getConnectionState: () => state,
    getQr: () => qr,
    getLinkedNumber: () => (state === 'connected' ? '628123456789' : undefined),
    requestQr: async (): Promise<QrResult> => ({ qr: qr ?? 'mock-qr', expiresAt: Date.now() + 60_000 }),
    sendText: async (): Promise<SendResult> => ({ messageId: 'x', timestamp: 0 }),
    sendMedia: async (): Promise<SendResult> => ({ messageId: 'x', timestamp: 0 }),
    onEvent: () => undefined,
  };
}

async function makeApp(state: ConnectionState, qr?: string) {
  const db = makeDb();
  const apiKeyRepo = new SqliteApiKeyRepository(db);
  const outboxRepo = new SqliteOutboxRepository(db);
  const configRepo = new SqliteWebhookConfigRepository(db);
  const provider = makeProvider(state, qr);
  return buildServer({
    provider,
    apiKeyRepo,
    authService: new AuthService(provider, outboxRepo),
    messageService: new MessageService(provider),
    webhookService: new WebhookService(configRepo),
  });
}

describe('GET /auth/qr', () => {
  it('returns 200 text/html without auth', async () => {
    const app = await makeApp('connecting');
    const res = await app.inject({ method: 'GET', url: '/auth/qr' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toMatch(/text\/html/);
  });

  it('contains QR image when qr_pending with QR', async () => {
    const app = await makeApp('qr_pending', '2@mock-qr-data');
    const res = await app.inject({ method: 'GET', url: '/auth/qr' });
    expect(res.body).toContain('<img');
    expect(res.body).toContain('data:image/png;base64,');
  });

  it('shows connected state', async () => {
    const app = await makeApp('connected');
    const res = await app.inject({ method: 'GET', url: '/auth/qr' });
    expect(res.body).toContain('Connected');
    expect(res.body).toContain('628123456789');
  });

  it('shows waiting message when no QR yet', async () => {
    const app = await makeApp('connecting');
    const res = await app.inject({ method: 'GET', url: '/auth/qr' });
    expect(res.body).toContain('Waiting');
  });
});
