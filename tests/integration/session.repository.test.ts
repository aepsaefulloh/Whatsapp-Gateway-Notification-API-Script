import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteSessionRepository } from '../../src/repositories/session.repository.js';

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

describe('SqliteSessionRepository', () => {
  let repo: SqliteSessionRepository;
  let db: Database.Database;

  beforeEach(() => {
    db = makeDb();
    repo = new SqliteSessionRepository(db);
  });

  it('loadCreds returns null when no session exists', async () => {
    expect(await repo.loadCreds()).toBeNull();
  });

  it('saveCreds then loadCreds round-trips', async () => {
    const creds = { registrationId: 42, advSecretKey: 'abc' };
    await repo.saveCreds(creds);
    expect(await repo.loadCreds()).toEqual(creds);
  });

  it('saveCreds is idempotent — second save overwrites', async () => {
    await repo.saveCreds({ v: 1 });
    await repo.saveCreds({ v: 2 });
    const loaded = await repo.loadCreds();
    expect((loaded as Record<string, unknown>)['v']).toBe(2);
  });

  it('setKeys then getKeys returns only requested ids', async () => {
    await repo.setKeys('pre-key', { '1': { key: 'abc' }, '2': { key: 'xyz' } });
    const result = await repo.getKeys('pre-key', ['1', '99']);
    expect(result['1']).toEqual({ key: 'abc' });
    expect('99' in result).toBe(false);
  });

  it('setKeys merges — does not clobber other ids in same type', async () => {
    await repo.setKeys('session', { a: 1 });
    await repo.setKeys('session', { b: 2 });
    const result = await repo.getKeys('session', ['a', 'b']);
    expect(result).toEqual({ a: 1, b: 2 });
  });

  it('setKeys is isolated per type', async () => {
    await repo.setKeys('pre-key', { x: 1 });
    const result = await repo.getKeys('session', ['x']);
    expect(Object.keys(result)).toHaveLength(0);
  });

  it('setConnectionState works before saveCreds (upsert)', async () => {
    await repo.setConnectionState('connecting');
    const row = db
      .prepare('SELECT connection_state FROM whatsapp_sessions WHERE session_id=?')
      .get('default') as { connection_state: string } | undefined;
    expect(row?.connection_state).toBe('connecting');
  });

  it('setConnectionState persists linkedNumber', async () => {
    await repo.setConnectionState('connected', '+628123456789');
    const row = db
      .prepare('SELECT linked_number FROM whatsapp_sessions WHERE session_id=?')
      .get('default') as { linked_number: string } | undefined;
    expect(row?.linked_number).toBe('+628123456789');
  });

  it('clear deletes the session row', async () => {
    await repo.saveCreds({ x: 1 });
    await repo.clear();
    expect(await repo.loadCreds()).toBeNull();
  });
});
