import { it, expect } from 'vitest';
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

function makeProvider(): IWhatsAppProvider {
  return {
    connect: async () => undefined,
    disconnect: async () => undefined,
    getConnectionState: (): ConnectionState => 'connected',
    getQr: () => undefined,
    getLinkedNumber: () => '628123456789',
    requestQr: async (): Promise<QrResult> => ({ qr: 'mock-qr', expiresAt: Date.now() + 60_000 }),
    sendText: async (): Promise<SendResult> => ({ messageId: 'msg-1', timestamp: 1_000_000 }),
    sendMedia: async (): Promise<SendResult> => ({ messageId: 'msg-2', timestamp: 1_000_001 }),
    onEvent: () => undefined,
  };
}

const VALID_CONFIG = {
  targetUrl: 'https://example.com/hook',
  secret: 'supersecretkey1234',
  subscribedEvents: ['message.inbound'],
  isActive: true,
};

it('POST /api/v1/webhooks/config — persists config, secret never returned', async () => {
  const db = makeDb();
  const apiKeyRepo = new SqliteApiKeyRepository(db);
  const outboxRepo = new SqliteOutboxRepository(db);
  const configRepo = new SqliteWebhookConfigRepository(db);
  const provider = makeProvider();
  const { plaintext } = apiKeyRepo.create('test');

  const app = await buildServer({
    provider,
    apiKeyRepo,
    authService: new AuthService(provider, outboxRepo),
    messageService: new MessageService(provider),
    webhookService: new WebhookService(configRepo),
  });

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/config',
    headers: { 'x-api-key': plaintext },
    payload: VALID_CONFIG,
  });

  expect(res.statusCode).toBe(200);
  const body = res.json<{ success: boolean; data: Record<string, unknown> }>();
  expect(body.success).toBe(true);
  expect(body.data['targetUrl']).toBe(VALID_CONFIG.targetUrl);
  expect(body.data['secret']).toBeUndefined();
  expect(body.data['subscribedEvents']).toEqual(['message.inbound']);
});

it('POST /api/v1/webhooks/config — 422 on non-HTTPS url', async () => {
  const db = makeDb();
  const apiKeyRepo = new SqliteApiKeyRepository(db);
  const outboxRepo = new SqliteOutboxRepository(db);
  const configRepo = new SqliteWebhookConfigRepository(db);
  const provider = makeProvider();
  const { plaintext } = apiKeyRepo.create('test');

  const app = await buildServer({
    provider,
    apiKeyRepo,
    authService: new AuthService(provider, outboxRepo),
    messageService: new MessageService(provider),
    webhookService: new WebhookService(configRepo),
  });

  const res = await app.inject({
    method: 'POST',
    url: '/api/v1/webhooks/config',
    headers: { 'x-api-key': plaintext },
    payload: { ...VALID_CONFIG, targetUrl: 'http://example.com/hook' },
  });

  expect(res.statusCode).toBe(422);
});
