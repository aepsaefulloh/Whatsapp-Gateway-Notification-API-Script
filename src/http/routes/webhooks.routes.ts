import type { FastifyInstance } from 'fastify';
import { makeAuthHook } from '../middleware/auth.js';
import { makeWebhooksController } from '../controllers/webhooks.controller.js';
import type { IApiKeyRepository } from '../../repositories/apikey.repository.js';
import type { WebhookService } from '../../services/webhook.service.js';

export async function webhooksRoutes(
  app: FastifyInstance,
  opts: { apiKeyRepo: IApiKeyRepository; webhookService: WebhookService },
): Promise<void> {
  app.addHook('preHandler', makeAuthHook(opts.apiKeyRepo));
  const ctrl = makeWebhooksController(opts.webhookService);
  app.post('/webhooks/config', ctrl.upsertConfig.bind(ctrl));
}
