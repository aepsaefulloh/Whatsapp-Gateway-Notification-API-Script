import type { FastifyInstance } from 'fastify';
import { makeAuthHook } from '../middleware/auth.js';
import { makeAuthController } from '../controllers/auth.controller.js';
import type { IApiKeyRepository } from '../../repositories/apikey.repository.js';
import type { AuthService } from '../../services/auth.service.js';

export async function authRoutes(
  app: FastifyInstance,
  opts: { apiKeyRepo: IApiKeyRepository; authService: AuthService },
): Promise<void> {
  app.addHook('preHandler', makeAuthHook(opts.apiKeyRepo));
  const ctrl = makeAuthController(opts.authService);
  app.post('/auth/qr', ctrl.requestQr.bind(ctrl));
}
