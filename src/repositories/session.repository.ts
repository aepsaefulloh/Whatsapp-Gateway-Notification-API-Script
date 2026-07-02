import Database from 'better-sqlite3';
import type { ConnectionState } from '../providers/whatsapp.provider.js';

export interface ISessionRepository {
  loadCreds(): Promise<Record<string, unknown> | null>;
  saveCreds(creds: Record<string, unknown>): Promise<void>;
  getKeys(type: string, ids: string[]): Promise<Record<string, unknown>>;
  setKeys(type: string, data: Record<string, unknown>): Promise<void>;
  setConnectionState(state: ConnectionState, linkedNumber?: string): Promise<void>;
  clear(): Promise<void>;
}

interface RawSessionRow {
  creds_json: string;
  keys_json: string;
}

export class SqliteSessionRepository implements ISessionRepository {
  private static readonly SESSION_ID = 'default';

  constructor(private readonly db: Database.Database) {}

  async loadCreds(): Promise<Record<string, unknown> | null> {
    const row = this.db
      .prepare('SELECT creds_json FROM whatsapp_sessions WHERE session_id=?')
      .get(SqliteSessionRepository.SESSION_ID) as Pick<RawSessionRow, 'creds_json'> | undefined;

    if (!row || row.creds_json === '{}') return null;
    return JSON.parse(row.creds_json) as Record<string, unknown>;
  }

  async saveCreds(creds: Record<string, unknown>): Promise<void> {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO whatsapp_sessions (session_id, creds_json, keys_json, created_at, updated_at)
         VALUES (?, ?, '{}', ?, ?)
         ON CONFLICT(session_id) DO UPDATE SET creds_json=excluded.creds_json, updated_at=excluded.updated_at`,
      )
      .run(SqliteSessionRepository.SESSION_ID, JSON.stringify(creds), now, now);
  }

  async getKeys(type: string, ids: string[]): Promise<Record<string, unknown>> {
    const row = this.db
      .prepare('SELECT keys_json FROM whatsapp_sessions WHERE session_id=?')
      .get(SqliteSessionRepository.SESSION_ID) as Pick<RawSessionRow, 'keys_json'> | undefined;

    if (!row) return {};

    const allKeys = JSON.parse(row.keys_json) as Record<string, Record<string, unknown>>;
    const typeKeys: Record<string, unknown> = allKeys[type] ?? {};
    const result: Record<string, unknown> = {};
    for (const id of ids) {
      const value = typeKeys[id];
      if (value !== undefined) result[id] = value;
    }
    return result;
  }

  async setKeys(type: string, data: Record<string, unknown>): Promise<void> {
    const now = Date.now();
    this.db.transaction(() => {
      const row = this.db
        .prepare('SELECT keys_json FROM whatsapp_sessions WHERE session_id=?')
        .get(SqliteSessionRepository.SESSION_ID) as Pick<RawSessionRow, 'keys_json'> | undefined;

      const allKeys = row
        ? (JSON.parse(row.keys_json) as Record<string, Record<string, unknown>>)
        : {};
      allKeys[type] = { ...(allKeys[type] ?? {}), ...data };

      this.db
        .prepare(
          `INSERT INTO whatsapp_sessions (session_id, creds_json, keys_json, created_at, updated_at)
           VALUES (?, '{}', ?, ?, ?)
           ON CONFLICT(session_id) DO UPDATE SET keys_json=excluded.keys_json, updated_at=excluded.updated_at`,
        )
        .run(SqliteSessionRepository.SESSION_ID, JSON.stringify(allKeys), now, now);
    })();
  }

  async setConnectionState(state: ConnectionState, linkedNumber?: string): Promise<void> {
    const now = Date.now();
    this.db
      .prepare(
        `INSERT INTO whatsapp_sessions (session_id, creds_json, keys_json, connection_state, linked_number, created_at, updated_at)
         VALUES (?, '{}', '{}', ?, ?, ?, ?)
         ON CONFLICT(session_id) DO UPDATE SET connection_state=excluded.connection_state, linked_number=excluded.linked_number, updated_at=excluded.updated_at`,
      )
      .run(SqliteSessionRepository.SESSION_ID, state, linkedNumber ?? null, now, now);
  }

  async clear(): Promise<void> {
    this.db
      .prepare('DELETE FROM whatsapp_sessions WHERE session_id=?')
      .run(SqliteSessionRepository.SESSION_ID);
  }
}
