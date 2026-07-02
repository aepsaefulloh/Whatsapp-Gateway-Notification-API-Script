import type { FastifyRequest, FastifyReply } from 'fastify';
import { ok } from '../../schemas/common.schema.js';
import type { AuthService } from '../../services/auth.service.js';

export function makeStatusController(service: AuthService): { getStatus(_req: FastifyRequest, reply: FastifyReply): Promise<void> } {
  return {
    async getStatus(_req: FastifyRequest, reply: FastifyReply): Promise<void> {
      await reply.send(ok(service.getStatus()));
    },
  };
}
