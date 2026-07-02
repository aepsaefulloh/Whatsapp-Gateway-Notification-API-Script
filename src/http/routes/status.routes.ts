import type { FastifyInstance } from 'fastify';
import { makeAuthHook } from '../middleware/auth.js';
import { makeStatusController } from '../controllers/status.controller.js';
import type { IApiKeyRepository } from '../../repositories/apikey.repository.js';
import type { AuthService } from '../../services/auth.service.js';

export async function statusRoutes(
  app: FastifyInstance,
  opts: { apiKeyRepo: IApiKeyRepository; authService: AuthService },
): Promise<void> {
  app.addHook('preHandler', makeAuthHook(opts.apiKeyRepo));
  const ctrl = makeStatusController(opts.authService);
  app.get('/status', ctrl.getStatus.bind(ctrl));
}
