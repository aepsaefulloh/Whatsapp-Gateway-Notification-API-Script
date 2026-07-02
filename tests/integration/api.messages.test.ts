import { describe, it, expect } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buildServer } from '../../src/http/server.js';
import { SqliteApiKeyRepository } from '../../src/repositories/apikey.repository.js';
import { SqliteOutboxRepository } from '../../src/repositories/outbox.repository.js';
import { AuthService } from '../../src/services/auth.service.js';
import { MessageService } from '../../src/services/message.service.js';
import { WebhookService } from '../../src/services/webhook.service.js';
import { SqliteWebhookConfigRepository } from '../../src/repositories/webhook-config.repository.js';
import type { IWhatsAppProvider, ConnectionState, QrResult, SendResult } from '../../src/providers/whatsapp.provider.js';
import type { FastifyInstance } from 'fastify';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SQL = readFileSync(join(__dirname, '../../src/db/migrations/001_init.sql'), 'utf8');

function makeDb(): Database.Database {
  const db = new Database(':memory:');
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  db.exec(SQL);
  db.prepare("INSERT OR IGNORE INTO whatsapp_sessions (session_id, created_at, updated_at) VALUES ('default', 0, 0)").run();
  return db;
}

function makeProvider(state: ConnectionState = 'connected'): IWhatsAppProvider {
  return {
    connect: async () => undefined,
    disconnect: async () => undefined,
    getConnectionState: () => state,
    getQr: () => undefined,
    getLinkedNumber: () => (state === 'connected' ? '628123456789' : undefined),
    requestQr: async (): Promise<QrResult> => ({ qr: 'mock-qr', expiresAt: Date.now() + 60_000 }),
    sendText: async (): Promise<SendResult> => ({ messageId: 'msg-1', timestamp: 1_000_000 }),
    sendMedia: async (): Promise<SendResult> => ({ messageId: 'msg-2', timestamp: 1_000_001 }),
    onEvent: () => undefined,
  };
}

async function buildApp(state: ConnectionState = 'connected'): Promise<{ app: FastifyInstance; apiKey: string }> {
  const db = makeDb();
  const apiKeyRepo = new SqliteApiKeyRepository(db);
  const outboxRepo = new SqliteOutboxRepository(db);
  const configRepo = new SqliteWebhookConfigRepository(db);
  const provider = makeProvider(state);

  const { plaintext } = apiKeyRepo.create('test-key');

  const authService = new AuthService(provider, outboxRepo);
  const messageService = new MessageService(provider);
  const webhookService = new WebhookService(configRepo);

  const app = await buildServer({ provider, apiKeyRepo, authService, messageService, webhookService });
  return { app, apiKey: plaintext };
}

describe('POST /api/v1/messages/send-text', () => {
  it('202 happy path', async () => {
    const { app, apiKey } = await buildApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send-text',
      headers: { 'x-api-key': apiKey },
      payload: { to: '628123456789', text: 'hello' },
    });
    expect(res.statusCode).toBe(202);
    expect(res.json<{ success: boolean }>().success).toBe(true);
  });

  it('422 invalid body', async () => {
    const { app, apiKey } = await buildApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send-text',
      headers: { 'x-api-key': apiKey },
      payload: { to: '+62-invalid', text: '' },
    });
    expect(res.statusCode).toBe(422);
  });

  it('401 missing API key', async () => {
    const { app } = await buildApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send-text',
      payload: { to: '628123456789', text: 'hello' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('401 wrong API key', async () => {
    const { app } = await buildApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send-text',
      headers: { 'x-api-key': 'bad-key' },
      payload: { to: '628123456789', text: 'hello' },
    });
    expect(res.statusCode).toBe(401);
  });

  it('409 not connected', async () => {
    const { app, apiKey } = await buildApp('disconnected');
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send-text',
      headers: { 'x-api-key': apiKey },
      payload: { to: '628123456789', text: 'hello' },
    });
    expect(res.statusCode).toBe(409);
  });
});

describe('POST /api/v1/messages/send-media', () => {
  it('202 with URL', async () => {
    const { app, apiKey } = await buildApp();
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send-media',
      headers: { 'x-api-key': apiKey },
      payload: { to: '628123456789', media: { url: 'https://example.com/img.jpg' }, mimeType: 'image/jpeg' },
    });
    expect(res.statusCode).toBe(202);
  });

  it('413 oversize base64', async () => {
    const { app, apiKey } = await buildApp();
    const bigBase64 = Buffer.alloc(17 * 1024 * 1024).toString('base64');
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/messages/send-media',
      headers: { 'x-api-key': apiKey },
      payload: { to: '628123456789', media: { base64: bigBase64 }, mimeType: 'image/jpeg' },
    });
    expect(res.statusCode).toBe(413);
  });
});
