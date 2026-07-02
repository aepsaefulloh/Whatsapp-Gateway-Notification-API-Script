import { z } from 'zod';

export const WebhookConfigRequest = z.object({
  targetUrl: z.string().url().startsWith('https://', 'HTTPS required'),
  secret: z.string().min(16).max(128),
  subscribedEvents: z.array(z.enum(['message.inbound', 'message.status'])).min(1),
  isActive: z.boolean().default(true),
});

export const WebhookDeliveryBody = z.object({
  id: z.string(),
  event: z.enum(['message.inbound', 'message.status']),
  timestamp: z.number().int(),
  data: z.record(z.unknown()),
});

export type WebhookConfigInput = z.infer<typeof WebhookConfigRequest>;
