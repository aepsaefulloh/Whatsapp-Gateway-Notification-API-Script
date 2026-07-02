import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';

export type OutboxStatus = 'pending' | 'processing' | 'sent' | 'dead';

export interface OutboxInsert {
  sessionId: string;
  eventType: string;
  payloadJson: string;
  maxRetries: number;
  createdAt: number;
}

export interface OutboxRow {
  id: string;
  sessionId: string;
  eventType: string;
  payloadJson: string;
  status: OutboxStatus;
  retryCount: number;
  maxRetries: number;
  nextRetryAt: number;
  lockedAt: number | null;
  errorLog: string | null;
  createdAt: number;
  sentAt: number | null;
}

export interface IOutboxRepository {
  insert(event: OutboxInsert): void;
  claimBatch(now: number, limit: number): OutboxRow[];
  markSent(id: string, now: number): void;
  reschedule(id: string, retryCount: number, nextRetryAt: number, errorLog: string): void;
  markDead(id: string, errorLog: string): void;
  recoverStuck(now: number, thresholdMs: number): void;
  cleanupSent(olderThanMs: number, now: number): void;
  counts(): { pending: number; dead: number };
}

interface RawOutboxRow {
  id: string;
  session_id: string;
  event_type: string;
  payload_json: string;
  status: string;
  retry_count: number;
  max_retries: number;
  next_retry_at: number;
  locked_at: number | null;
  error_log: string | null;
  created_at: number;
  sent_at: number | null;
}

function toOutboxRow(r: RawOutboxRow): OutboxRow {
  return {
    id: r.id,
    sessionId: r.session_id,
    eventType: r.event_type,
    payloadJson: r.payload_json,
    status: r.status as OutboxStatus,
    retryCount: r.retry_count,
    maxRetries: r.max_retries,
    nextRetryAt: r.next_retry_at,
    lockedAt: r.locked_at,
    errorLog: r.error_log,
    createdAt: r.created_at,
    sentAt: r.sent_at,
  };
}

export class SqliteOutboxRepository implements IOutboxRepository {
  constructor(private readonly db: Database.Database) {}

  insert(event: OutboxInsert): void {
    this.db
      .prepare(
        `INSERT INTO webhook_outbox (id, session_id, event_type, payload_json, status, retry_count, max_retries, next_retry_at, created_at)
         VALUES (?, ?, ?, ?, 'pending', 0, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        event.sessionId,
        event.eventType,
        event.payloadJson,
        event.maxRetries,
        event.createdAt,
        event.createdAt,
      );
  }

  claimBatch(now: number, limit: number): OutboxRow[] {
    return this.db.transaction((): OutboxRow[] => {
      const candidates = this.db
        .prepare(
          `SELECT id FROM webhook_outbox WHERE status='pending' AND next_retry_at<=? ORDER BY next_retry_at ASC LIMIT ?`,
        )
        .all(now, limit) as Array<{ id: string }>;

      if (candidates.length === 0) return [];

      const ids = candidates.map((c) => c.id);
      const ph = ids.map(() => '?').join(',');

      this.db
        .prepare(`UPDATE webhook_outbox SET status='processing', locked_at=? WHERE id IN (${ph})`)
        .run(now, ...ids);

      return (
        this.db
          .prepare(`SELECT * FROM webhook_outbox WHERE id IN (${ph})`)
          .all(...ids) as RawOutboxRow[]
      ).map(toOutboxRow);
    })();
  }

  markSent(id: string, now: number): void {
    this.db
      .prepare(`UPDATE webhook_outbox SET status='sent', sent_at=?, locked_at=NULL WHERE id=?`)
      .run(now, id);
  }

  reschedule(id: string, retryCount: number, nextRetryAt: number, errorLog: string): void {
    this.db
      .prepare(
        `UPDATE webhook_outbox SET status='pending', retry_count=?, next_retry_at=?, error_log=?, locked_at=NULL WHERE id=?`,
      )
      .run(retryCount, nextRetryAt, errorLog, id);
  }

  markDead(id: string, errorLog: string): void {
    this.db
      .prepare(`UPDATE webhook_outbox SET status='dead', error_log=?, locked_at=NULL WHERE id=?`)
      .run(errorLog, id);
  }

  recoverStuck(now: number, thresholdMs: number): void {
    this.db
      .prepare(
        `UPDATE webhook_outbox SET status='pending', locked_at=NULL WHERE status='processing' AND locked_at IS NOT NULL AND locked_at<=?`,
      )
      .run(now - thresholdMs);
  }

  cleanupSent(olderThanMs: number, now: number): void {
    this.db
      .prepare(`DELETE FROM webhook_outbox WHERE status='sent' AND sent_at<=?`)
      .run(now - olderThanMs);
  }

  counts(): { pending: number; dead: number } {
    const row = this.db
      .prepare(
        `SELECT
           SUM(CASE WHEN status='pending'    THEN 1 ELSE 0 END) AS pending,
           SUM(CASE WHEN status='processing' THEN 1 ELSE 0 END) AS processing,
           SUM(CASE WHEN status='dead'       THEN 1 ELSE 0 END) AS dead
         FROM webhook_outbox`,
      )
      .get() as { pending: number | null; dead: number | null };

    return { pending: row.pending ?? 0, dead: row.dead ?? 0 };
  }
}
