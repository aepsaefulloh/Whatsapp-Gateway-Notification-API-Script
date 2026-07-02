import type { FastifyInstance } from 'fastify';
import { makeAuthHook } from '../middleware/auth.js';
import { makeMessagesController } from '../controllers/messages.controller.js';
import type { IApiKeyRepository } from '../../repositories/apikey.repository.js';
import type { MessageService } from '../../services/message.service.js';

export async function messagesRoutes(
  app: FastifyInstance,
  opts: { apiKeyRepo: IApiKeyRepository; messageService: MessageService },
): Promise<void> {
  app.addHook('preHandler', makeAuthHook(opts.apiKeyRepo));
  const ctrl = makeMessagesController(opts.messageService);
  app.post('/messages/send-text', ctrl.sendText.bind(ctrl));
  app.post('/messages/send-media', ctrl.sendMedia.bind(ctrl));
}
