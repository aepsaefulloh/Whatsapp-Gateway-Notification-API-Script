import { eventBus } from '../events/event-bus.js';
import { env } from '../config/env.js';
import type { IOutboxRepository } from '../repositories/outbox.repository.js';
import type { IWebhookConfigRepository } from '../repositories/webhook-config.repository.js';

const SESSION_ID = 'default';

export function startOutboxWriter(
  outboxRepo: IOutboxRepository,
  configRepo: IWebhookConfigRepository,
): void {
  eventBus.on('wa_event', (event) => {
    const config = configRepo.getActive(SESSION_ID);
    // Skip only when a config exists and the event type is not subscribed
    if (config !== null && !config.subscribedEvents.includes(event.type)) return;

    const now = Date.now();
    outboxRepo.insert({
      sessionId: SESSION_ID,
      eventType: event.type,
      payloadJson: JSON.stringify({ event: event.type, timestamp: event.timestamp, data: event.data }),
      maxRetries: env.WEBHOOK_MAX_RETRIES,
      createdAt: now,
    });
  });
}
