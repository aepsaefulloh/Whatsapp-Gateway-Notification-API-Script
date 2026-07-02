import type { IWebhookConfigRepository, WebhookConfigRow } from '../repositories/webhook-config.repository.js';
import type { WebhookConfigInput } from '../schemas/webhook.schema.js';

export interface WebhookConfigResult {
  id: string;
  targetUrl: string;
  subscribedEvents: string[];
  isActive: boolean;
}

export class WebhookService {
  constructor(private readonly configRepo: IWebhookConfigRepository) {}

  upsert(input: WebhookConfigInput): WebhookConfigResult {
    const id = this.configRepo.upsert({
      sessionId: 'default',
      targetUrl: input.targetUrl,
      secret: input.secret,
      subscribedEvents: input.subscribedEvents,
      isActive: input.isActive,
    });
    return { id, targetUrl: input.targetUrl, subscribedEvents: input.subscribedEvents, isActive: input.isActive };
  }

  getActive(): WebhookConfigRow | null {
    return this.configRepo.getActive('default');
  }
}
