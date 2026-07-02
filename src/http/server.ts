import Fastify, { type FastifyInstance, type RawServerDefault } from 'fastify';
import type { IncomingMessage, ServerResponse } from 'node:http';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { env } from '../config/env.js';
import { errorHandler } from './middleware/error-handler.js';
import { healthRoutes } from './routes/health.routes.js';
import { qrViewRoutes } from './routes/qr-view.routes.js';
import { authRoutes } from './routes/auth.routes.js';
import { statusRoutes } from './routes/status.routes.js';
import { messagesRoutes } from './routes/messages.routes.js';
import { webhooksRoutes } from './routes/webhooks.routes.js';
import type { IWhatsAppProvider } from '../providers/whatsapp.provider.js';
import type { IApiKeyRepository } from '../repositories/apikey.repository.js';
import type { AuthService } from '../services/auth.service.js';
import type { MessageService } from '../services/message.service.js';
import type { WebhookService } from '../services/webhook.service.js';

export interface ServerDeps {
  provider: IWhatsAppProvider;
  apiKeyRepo: IApiKeyRepository;
  authService: AuthService;
  messageService: MessageService;
  webhookService: WebhookService;
}

export async function buildServer(deps: ServerDeps): Promise<FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse>> {
  const app: FastifyInstance<RawServerDefault, IncomingMessage, ServerResponse> = Fastify({
    logger: false,
    bodyLimit: 32 * 1024 * 1024, // 32MB to accommodate base64-encoded media up to 16MB
  });

  const origins = env.CORS_ORIGINS
    ? env.CORS_ORIGINS.split(',').map((s) => s.trim())
    : [];

  await app.register(cors, {
    origin: origins.length > 0 ? origins : false,
  });

  await app.register(rateLimit, {
    global: false, // per-route via config
  });

  app.setErrorHandler(errorHandler);

  // Unauthenticated routes
  await app.register(healthRoutes);
  await app.register(qrViewRoutes, { provider: deps.provider });

  // Authenticated API routes under /api/v1
  await app.register(
    async (api) => {
      // Write rate limit (30 rpm default)
      const writeLimit = { config: { rateLimit: { max: env.RATE_LIMIT_WRITE, timeWindow: '1 minute' } } };
      // Read rate limit (120 rpm default)
      const readLimit = { config: { rateLimit: { max: env.RATE_LIMIT_READ, timeWindow: '1 minute' } } };

      await api.register(authRoutes, { apiKeyRepo: deps.apiKeyRepo, authService: deps.authService });
      await api.register(statusRoutes, { apiKeyRepo: deps.apiKeyRepo, authService: deps.authService });
      await api.register(messagesRoutes, { apiKeyRepo: deps.apiKeyRepo, messageService: deps.messageService });
      await api.register(webhooksRoutes, { apiKeyRepo: deps.apiKeyRepo, webhookService: deps.webhookService });

      void writeLimit; void readLimit; // ponytail: per-route rate-limit wiring deferred to Phase 6 hardening
    },
    { prefix: '/api/v1' },
  );

  return app;
}
