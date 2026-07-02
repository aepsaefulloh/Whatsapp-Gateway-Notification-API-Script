import { randomBytes, randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { hashApiKey } from '../lib/crypto.js';

export interface ApiKeyRow {
  id: string;
  label: string;
  ipAllowlist: string[];
  isActive: boolean;
  lastUsedAt: number | null;
  createdAt: number;
}

export interface IApiKeyRepository {
  create(label: string, ipAllowlist?: string[]): { id: string; plaintext: string };
  verify(plaintext: string): { id: string; ipAllowlist: string[] } | null;
  touch(id: string): void;
  list(): ApiKeyRow[];
  revoke(id: string): void;
}

interface RawApiKeyRow {
  id: string;
  label: string;
  ip_allowlist: string;
  is_active: number;
  last_used_at: number | null;
  created_at: number;
}

interface RawVerifyRow {
  id: string;
  ip_allowlist: string;
}

export class SqliteApiKeyRepository implements IApiKeyRepository {
  constructor(private readonly db: Database.Database) {}

  create(label: string, ipAllowlist: string[] = []): { id: string; plaintext: string } {
    const id = randomUUID();
    const plaintext = randomBytes(32).toString('hex');
    this.db
      .prepare(
        `INSERT INTO api_keys (id, key_hash, label, ip_allowlist, is_active, created_at)
         VALUES (?, ?, ?, ?, 1, ?)`,
      )
      .run(id, hashApiKey(plaintext), label, JSON.stringify(ipAllowlist), Date.now());
    return { id, plaintext };
  }

  verify(plaintext: string): { id: string; ipAllowlist: string[] } | null {
    const row = this.db
      .prepare('SELECT id, ip_allowlist FROM api_keys WHERE key_hash=? AND is_active=1')
      .get(hashApiKey(plaintext)) as RawVerifyRow | undefined;

    if (!row) return null;
    return { id: row.id, ipAllowlist: JSON.parse(row.ip_allowlist) as string[] };
  }

  touch(id: string): void {
    this.db.prepare('UPDATE api_keys SET last_used_at=? WHERE id=?').run(Date.now(), id);
  }

  list(): ApiKeyRow[] {
    const rows = this.db
      .prepare(
        'SELECT id, label, ip_allowlist, is_active, last_used_at, created_at FROM api_keys ORDER BY created_at DESC, rowid DESC',
      )
      .all() as RawApiKeyRow[];

    return rows.map((r) => ({
      id: r.id,
      label: r.label,
      ipAllowlist: JSON.parse(r.ip_allowlist) as string[],
      isActive: r.is_active === 1,
      lastUsedAt: r.last_used_at,
      createdAt: r.created_at,
    }));
  }

  revoke(id: string): void {
    this.db.prepare('UPDATE api_keys SET is_active=0 WHERE id=?').run(id);
  }
}
