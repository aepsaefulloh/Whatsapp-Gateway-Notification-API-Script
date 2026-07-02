import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteOutboxRepository } from '../../src/repositories/outbox.repository.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const migrationSql = readFileSync(
  join(__dirname, '../../src/db/migrations/001_init.sql'),
  'utf-8',
);

function makeDb(): Database.Database {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  db.exec(migrationSql);
  return db;
}

function seedEvent(
  repo: SqliteOutboxRepository,
  overrides: { nextRetryAt?: number; maxRetries?: number } = {},
): void {
  repo.insert({
    sessionId: 'default',
    eventType: 'message.inbound',
    payloadJson: '{}',
    maxRetries: overrides.maxRetries ?? 5,
    createdAt: overrides.nextRetryAt ?? 1000,
  });
}

describe('SqliteOutboxRepository', () => {
  let repo: SqliteOutboxRepository;

  beforeEach(() => {
    repo = new SqliteOutboxRepository(makeDb());
  });

  it('insert then claimBatch returns the row', () => {
    seedEvent(repo, { nextRetryAt: 1000 });
    const batch = repo.claimBatch(2000, 10);
    expect(batch).toHaveLength(1);
    expect(batch[0]?.status).toBe('processing');
    expect(batch[0]?.eventType).toBe('message.inbound');
  });

  it('claimBatch respects next_retry_at — does not claim future rows', () => {
    seedEvent(repo, { nextRetryAt: 9999 });
    expect(repo.claimBatch(1000, 10)).toHaveLength(0);
  });

  it('claimBatch does not re-claim already-processing rows (race-safe)', () => {
    seedEvent(repo, { nextRetryAt: 1000 });
    const first = repo.claimBatch(2000, 10);
    const second = repo.claimBatch(2000, 10);
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(0);
  });

  it('markSent transitions to sent', () => {
    seedEvent(repo, { nextRetryAt: 1000 });
    const [row] = repo.claimBatch(2000, 10);
    repo.markSent(row!.id, 3000);
    expect(repo.counts()).toEqual({ pending: 0, dead: 0 });
  });

  it('reschedule returns row to pending with incremented retryCount', () => {
    seedEvent(repo, { nextRetryAt: 1000 });
    const [row] = repo.claimBatch(2000, 10);
    repo.reschedule(row!.id, 1, 5000, 'HTTP 500');
    const batch = repo.claimBatch(6000, 10);
    expect(batch[0]?.retryCount).toBe(1);
    expect(batch[0]?.status).toBe('processing');
    expect(batch[0]?.errorLog).toBe('HTTP 500');
  });

  it('markDead transitions to dead', () => {
    seedEvent(repo, { nextRetryAt: 1000 });
    const [row] = repo.claimBatch(2000, 10);
    repo.markDead(row!.id, 'too many failures');
    expect(repo.counts()).toEqual({ pending: 0, dead: 1 });
  });

  it('recoverStuck rescues rows stuck in processing', () => {
    seedEvent(repo, { nextRetryAt: 1000 });
    repo.claimBatch(2000, 10); // locks at t=2000
    repo.recoverStuck(65000, 60000); // now=65000, threshold=60s → rows locked at <=5000 recovered
    expect(repo.counts().pending).toBe(1);
  });

  it('recoverStuck does not recover recently-locked rows', () => {
    seedEvent(repo, { nextRetryAt: 1000 });
    repo.claimBatch(60000, 10); // locked at t=60000
    repo.recoverStuck(65000, 60000); // only rows locked at <=5000 are recovered
    expect(repo.counts().pending).toBe(0); // still processing
  });

  it('counts returns correct pending and dead', () => {
    seedEvent(repo, { nextRetryAt: 1000 });
    seedEvent(repo, { nextRetryAt: 1000 });
    const [a, b] = repo.claimBatch(2000, 10);
    repo.markDead(a!.id, 'err');
    repo.reschedule(b!.id, 1, 5000, 'retry');
    expect(repo.counts()).toEqual({ pending: 1, dead: 1 });
  });

  it('cleanupSent removes old sent rows', () => {
    seedEvent(repo, { nextRetryAt: 1000 });
    const [row] = repo.claimBatch(2000, 10);
    repo.markSent(row!.id, 3000);
    repo.cleanupSent(1000, 5000); // delete sent_at <= 4000
    const remaining = repo.claimBatch(99999, 10);
    expect(remaining).toHaveLength(0);
  });
});
