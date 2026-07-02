import { describe, it, expect, beforeEach } from 'vitest';
import Database from 'better-sqlite3';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SqliteApiKeyRepository } from '../../src/repositories/apikey.repository.js';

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

describe('SqliteApiKeyRepository', () => {
  let repo: SqliteApiKeyRepository;
  let db: Database.Database;

  beforeEach(() => {
    db = makeDb();
    repo = new SqliteApiKeyRepository(db);
  });

  it('create returns plaintext and stores hashed key', () => {
    const { id, plaintext } = repo.create('test-key');
    expect(plaintext).toMatch(/^[0-9a-f]{64}$/);
    const row = db
      .prepare('SELECT key_hash FROM api_keys WHERE id=?')
      .get(id) as { key_hash: string } | undefined;
    expect(row?.key_hash).not.toBe(plaintext);
    expect(row?.key_hash).toHaveLength(64);
  });

  it('verify returns id for valid key', () => {
    const { id, plaintext } = repo.create('my-key');
    const result = repo.verify(plaintext);
    expect(result?.id).toBe(id);
  });

  it('verify returns null for wrong key', () => {
    repo.create('my-key');
    expect(repo.verify('wrong-plaintext')).toBeNull();
  });

  it('verify stores empty IP allowlist by default', () => {
    const { plaintext } = repo.create('no-ip');
    const result = repo.verify(plaintext);
    expect(result?.ipAllowlist).toEqual([]);
  });

  it('verify returns correct IP allowlist', () => {
    const { plaintext } = repo.create('with-ip', ['1.2.3.4', '5.6.7.8']);
    const result = repo.verify(plaintext);
    expect(result?.ipAllowlist).toEqual(['1.2.3.4', '5.6.7.8']);
  });

  it('touch updates last_used_at', () => {
    const { id } = repo.create('touch-test');
    repo.touch(id);
    const row = db
      .prepare('SELECT last_used_at FROM api_keys WHERE id=?')
      .get(id) as { last_used_at: number | null } | undefined;
    expect(row?.last_used_at).toBeTypeOf('number');
  });

  it('revoke prevents subsequent verify', () => {
    const { id, plaintext } = repo.create('revoke-me');
    repo.revoke(id);
    expect(repo.verify(plaintext)).toBeNull();
  });

  it('list returns all keys newest-first', () => {
    repo.create('a');
    repo.create('b');
    const keys = repo.list();
    expect(keys).toHaveLength(2);
    expect(keys[0]?.label).toBe('b');
  });
});
