import type { FastifyRequest, FastifyReply } from 'fastify';
import { ok } from '../../schemas/common.schema.js';
import type { AuthService } from '../../services/auth.service.js';

export function makeAuthController(service: AuthService): { requestQr(_req: FastifyRequest, reply: FastifyReply): Promise<void> } {
  return {
    async requestQr(_req: FastifyRequest, reply: FastifyReply): Promise<void> {
      const result = await service.requestQr();
      const status = service.getStatus();
      await reply.send(ok({ qr: result.qr, expiresAt: result.expiresAt, state: status.state }));
    },
  };
}
