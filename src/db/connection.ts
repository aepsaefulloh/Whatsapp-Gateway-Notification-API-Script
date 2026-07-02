import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { env } from '../config/env.js';

let db: Database.Database | undefined;

export function getDb(): Database.Database {
  if (!db) {
    mkdirSync(env.DATA_DIR, { recursive: true });
    db = new Database(join(env.DATA_DIR, 'gateway.db'));
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
  }
  return db;
}
