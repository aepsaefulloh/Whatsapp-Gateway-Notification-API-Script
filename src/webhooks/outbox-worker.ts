import { env } from '../config/env.js';
import { logger } from '../lib/logger.js';
import type { IOutboxRepository, OutboxRow } from '../repositories/outbox.repository.js';
import type { IWebhookConfigRepository } from '../repositories/webhook-config.repository.js';
import type { IWebhookDispatcher } from './dispatcher.js';
import { calcNextRetry } from './backoff.js';

const SESSION_ID = 'default';
const STUCK_THRESHOLD_MS = 60_000;
const BATCH_LIMIT = 20;
const CLEANUP_EVERY_N_TICKS = 100;
const CLEANUP_KEEP_MS = 7 * 24 * 60 * 60 * 1_000;

export class OutboxWorker {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private tickCount = 0;

  constructor(
    private readonly outboxRepo: IOutboxRepository,
    private readonly configRepo: IWebhookConfigRepository,
    private readonly dispatcher: IWebhookDispatcher,
  ) {}

  start(): void {
    this.schedule();
  }

  stop(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  // exposed for testing
  async runTick(): Promise<void> {
    const now = Date.now();
    this.outboxRepo.recoverStuck(now, STUCK_THRESHOLD_MS);

    const rows = this.outboxRepo.claimBatch(now, BATCH_LIMIT);
    await Promise.all(rows.map((row) => this.process(row, now)));

    this.tickCount++;
    if (this.tickCount % CLEANUP_EVERY_N_TICKS === 0) {
      this.outboxRepo.cleanupSent(CLEANUP_KEEP_MS, Date.now());
    }
  }

  private schedule(): void {
    this.timer = setTimeout(() => {
      void this.runTick()
        .catch((err: unknown) => logger.error({ err }, 'Outbox worker tick error'))
        .finally(() => this.schedule());
    }, env.WORKER_TICK_MS);
  }

  private async process(row: OutboxRow, now: number): Promise<void> {
    const config = this.configRepo.getActive(SESSION_ID);
    if (config === null || !config.isActive) {
      this.outboxRepo.markDead(row.id, 'No active webhook config');
      return;
    }

    const stored = JSON.parse(row.payloadJson) as Record<string, unknown>;
    const payload: Record<string, unknown> = { id: row.id, ...stored };

    const result = await this.dispatcher.deliver(
      { targetUrl: config.targetUrl, secret: config.secret, outboxId: row.id },
      payload,
    );

    if (result.ok) {
      this.outboxRepo.markSent(row.id, Date.now());
      return;
    }

    const nextCount = row.retryCount + 1;
    const errMsg = result.error ?? `HTTP ${result.httpStatus ?? 'unknown'}`;
    if (nextCount >= row.maxRetries) {
      this.outboxRepo.markDead(row.id, errMsg);
    } else {
      const nextAt = now + calcNextRetry(row.retryCount, env.WEBHOOK_BASE_DELAY_MS, env.WEBHOOK_MAX_DELAY_MS, 0);
      this.outboxRepo.reschedule(row.id, nextCount, nextAt, errMsg);
    }
  }
}
