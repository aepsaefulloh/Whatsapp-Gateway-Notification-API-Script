import type { FastifyRequest, FastifyReply } from 'fastify';
import { ok } from '../../schemas/common.schema.js';
import { WebhookConfigRequest } from '../../schemas/webhook.schema.js';
import { UnprocessableError } from '../../lib/errors.js';
import type { WebhookService } from '../../services/webhook.service.js';

export function makeWebhooksController(service: WebhookService): { upsertConfig(req: FastifyRequest, reply: FastifyReply): Promise<void> } {
  return {
    async upsertConfig(req: FastifyRequest, reply: FastifyReply): Promise<void> {
      const parsed = WebhookConfigRequest.safeParse(req.body);
      if (!parsed.success) throw new UnprocessableError(parsed.error.message);
      const result = service.upsert(parsed.data);
      await reply.send(ok(result));
    },
  };
}
