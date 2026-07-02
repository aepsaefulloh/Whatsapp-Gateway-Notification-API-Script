import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { SqliteOutboxRepository } from '../../src/repositories/outbox.repository.js';
import { SqliteWebhookConfigRepository } from '../../src/repositories/webhook-config.repository.js';
import { OutboxWorker } from '../../src/webhooks/outbox-worker.js';
import type { IWebhookDispatcher, DeliveryResult } from '../../src/webhooks/dispatcher.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SQL = readFileSync(join(__dirname, '../../src/db/migrations/001_init.sql'), 'utf8');

function makeDb(): Database.Database {
  const db = new Database(':memory:');
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  db.exec(SQL);
  return db;
}

function makeDispatcher(responses: DeliveryResult[]): { dispatcher: IWebhookDispatcher; callCount: () => number } {
  let i = 0;
  let calls = 0;
  const dispatcher: IWebhookDispatcher = {
    deliver: async (): Promise<DeliveryResult> => {
      calls++;
      const r = responses[i++];
      return r ?? { ok: true };
    },
  };
  return { dispatcher, callCount: () => calls };
}

const CONFIG_INPUT = {
  sessionId: 'default',
  targetUrl: 'http://example.com/hook',
  secret: 'test-secret',
  subscribedEvents: ['message.inbound'],
  isActive: true,
};

function insertPendingRow(outboxRepo: SqliteOutboxRepository): void {
  outboxRepo.insert({
    sessionId: 'default',
    eventType: 'message.inbound',
    payloadJson: JSON.stringify({ event: 'message.inbound', timestamp: 1000, data: {} }),
    maxRetries: 3,
    createdAt: Date.now(),
  });
}

describe('OutboxWorker', () => {
  let db: Database.Database;
  let outboxRepo: SqliteOutboxRepository;
  let configRepo: SqliteWebhookConfigRepository;

  beforeEach(() => {
    db = makeDb();
    outboxRepo = new SqliteOutboxRepository(db);
    configRepo = new SqliteWebhookConfigRepository(db);
    // seed session row required by FK
    db.prepare("INSERT OR IGNORE INTO whatsapp_sessions (session_id, created_at, updated_at) VALUES ('default', 0, 0)").run();
    configRepo.upsert(CONFIG_INPUT);
  });

  it('(a) 2xx → row becomes sent', async () => {
    const { dispatcher } = makeDispatcher([{ ok: true, httpStatus: 200 }]);
    const worker = new OutboxWorker(outboxRepo, configRepo, dispatcher);
    insertPendingRow(outboxRepo);

    await worker.runTick();

    const { pending, dead } = outboxRepo.counts();
    expect(pending).toBe(0);
    expect(dead).toBe(0);
    const row = db.prepare("SELECT status FROM webhook_outbox LIMIT 1").get() as { status: string };
    expect(row.status).toBe('sent');
  });

  it('(b) 500 then 2xx → row retried then sent', async () => {
    const { dispatcher } = makeDispatcher([
      { ok: false, httpStatus: 500, error: 'HTTP 500' },
      { ok: true, httpStatus: 200 },
    ]);
    const worker = new OutboxWorker(outboxRepo, configRepo, dispatcher);
    insertPendingRow(outboxRepo);

    await worker.runTick();
    // row is now rescheduled; bump next_retry_at to past so it's claimable
    db.prepare("UPDATE webhook_outbox SET next_retry_at=?, status='pending'").run(Date.now() - 1);

    await worker.runTick();

    const row = db.prepare("SELECT status, retry_count FROM webhook_outbox LIMIT 1").get() as { status: string; retry_count: number };
    expect(row.status).toBe('sent');
    expect(row.retry_count).toBe(1);
  });

  it('(c) always-500 → dead after maxRetries exhausted', async () => {
    // maxRetries=3: fail 3 times → dead on 3rd
    const { dispatcher, callCount } = makeDispatcher([
      { ok: false, httpStatus: 500, error: 'HTTP 500' },
      { ok: false, httpStatus: 500, error: 'HTTP 500' },
      { ok: false, httpStatus: 500, error: 'HTTP 500' },
    ]);
    const worker = new OutboxWorker(outboxRepo, configRepo, dispatcher);
    insertPendingRow(outboxRepo);

    for (let i = 0; i < 3; i++) {
      await worker.runTick();
      db.prepare("UPDATE webhook_outbox SET next_retry_at=? WHERE status='pending'").run(Date.now() - 1);
    }

    expect(callCount()).toBe(3);
    const row = db.prepare("SELECT status FROM webhook_outbox LIMIT 1").get() as { status: string };
    expect(row.status).toBe('dead');
  });

  it('(d) stuck processing row is recovered on next tick', async () => {
    const { dispatcher } = makeDispatcher([{ ok: true, httpStatus: 200 }]);
    const worker = new OutboxWorker(outboxRepo, configRepo, dispatcher);

    // Insert directly as processing with old locked_at (> 60s ago)
    outboxRepo.insert({
      sessionId: 'default',
      eventType: 'message.inbound',
      payloadJson: '{}',
      maxRetries: 3,
      createdAt: Date.now(),
    });
    db.prepare("UPDATE webhook_outbox SET status='processing', locked_at=?").run(Date.now() - 61_000);

    await worker.runTick();

    const row = db.prepare("SELECT status FROM webhook_outbox LIMIT 1").get() as { status: string };
    expect(row.status).toBe('sent');
  });

  it('(e) two concurrent ticks never deliver the same row twice', async () => {
    const { dispatcher, callCount } = makeDispatcher([{ ok: true, httpStatus: 200 }]);
    const worker = new OutboxWorker(outboxRepo, configRepo, dispatcher);
    insertPendingRow(outboxRepo);

    await Promise.all([worker.runTick(), worker.runTick()]);

    expect(callCount()).toBe(1);
    const row = db.prepare("SELECT status FROM webhook_outbox LIMIT 1").get() as { status: string };
    expect(row.status).toBe('sent');
  });
});
