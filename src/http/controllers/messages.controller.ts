import type { FastifyRequest, FastifyReply } from 'fastify';
import { ok } from '../../schemas/common.schema.js';
import { SendTextRequest, SendMediaRequest } from '../../schemas/message.schema.js';
import { UnprocessableError } from '../../lib/errors.js';
import type { MessageService } from '../../services/message.service.js';

export function makeMessagesController(service: MessageService): { sendText(req: FastifyRequest, reply: FastifyReply): Promise<void>; sendMedia(req: FastifyRequest, reply: FastifyReply): Promise<void> } {
  return {
    async sendText(req: FastifyRequest, reply: FastifyReply): Promise<void> {
      const parsed = SendTextRequest.safeParse(req.body);
      if (!parsed.success) throw new UnprocessableError(parsed.error.message);
      const result = await service.sendText(parsed.data);
      await reply.status(202).send(ok(result));
    },

    async sendMedia(req: FastifyRequest, reply: FastifyReply): Promise<void> {
      const parsed = SendMediaRequest.safeParse(req.body);
      if (!parsed.success) throw new UnprocessableError(parsed.error.message);
      const result = await service.sendMedia(parsed.data);
      await reply.status(202).send(ok(result));
    },
  };
}
