import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';

export interface WebhookConfigRow {
  id: string;
  sessionId: string;
  targetUrl: string;
  secret: string;
  subscribedEvents: string[];
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface WebhookConfigInput {
  sessionId: string;
  targetUrl: string;
  secret: string;
  subscribedEvents: string[];
  isActive: boolean;
}

export interface IWebhookConfigRepository {
  upsert(config: WebhookConfigInput): string;
  getActive(sessionId: string): WebhookConfigRow | null;
}

interface RawConfigRow {
  id: string;
  session_id: string;
  target_url: string;
  secret: string;
  subscribed_events: string;
  is_active: number;
  created_at: number;
  updated_at: number;
}

export class SqliteWebhookConfigRepository implements IWebhookConfigRepository {
  constructor(private readonly db: Database.Database) {}

  upsert(config: WebhookConfigInput): string {
    const existing = this.db
      .prepare('SELECT id FROM webhook_config WHERE session_id=?')
      .get(config.sessionId) as { id: string } | undefined;

    const now = Date.now();
    const events = JSON.stringify(config.subscribedEvents);
    const active = config.isActive ? 1 : 0;

    if (existing) {
      this.db
        .prepare(
          `UPDATE webhook_config
           SET target_url=?, secret=?, subscribed_events=?, is_active=?, updated_at=?
           WHERE id=?`,
        )
        .run(config.targetUrl, config.secret, events, active, now, existing.id);
      return existing.id;
    }

    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO webhook_config (id, session_id, target_url, secret, subscribed_events, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(id, config.sessionId, config.targetUrl, config.secret, events, active, now, now);
    return id;
  }

  getActive(sessionId: string): WebhookConfigRow | null {
    const row = this.db
      .prepare(
        `SELECT id, session_id, target_url, secret, subscribed_events, is_active, created_at, updated_at
         FROM webhook_config WHERE session_id=? AND is_active=1`,
      )
      .get(sessionId) as RawConfigRow | undefined;

    if (!row) return null;
    return {
      id: row.id,
      sessionId: row.session_id,
      targetUrl: row.target_url,
      secret: row.secret,
      subscribedEvents: JSON.parse(row.subscribed_events) as string[],
      isActive: row.is_active === 1,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}
