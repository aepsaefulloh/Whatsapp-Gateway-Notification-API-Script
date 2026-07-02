import { env } from './config/env.js';
import { logger } from './lib/logger.js';
import { getDb } from './db/connection.js';
import { runMigrations } from './db/migrate.js';
import { SqliteSessionRepository } from './repositories/session.repository.js';
import { SqliteApiKeyRepository } from './repositories/apikey.repository.js';
import { SqliteWebhookConfigRepository } from './repositories/webhook-config.repository.js';
import { SqliteOutboxRepository } from './repositories/outbox.repository.js';
import { BaileysProvider } from './providers/baileys/baileys.provider.js';
import { HttpDispatcher } from './webhooks/http-dispatcher.js';
import { startOutboxWriter } from './webhooks/outbox-writer.js';
import { OutboxWorker } from './webhooks/outbox-worker.js';
import { AuthService } from './services/auth.service.js';
import { MessageService } from './services/message.service.js';
import { WebhookService } from './services/webhook.service.js';
import { buildServer } from './http/server.js';

async function main(): Promise<void> {
  const db = getDb();
  runMigrations();

  const sessionRepo = new SqliteSessionRepository(db);
  const apiKeyRepo = new SqliteApiKeyRepository(db);
  const configRepo = new SqliteWebhookConfigRepository(db);
  const outboxRepo = new SqliteOutboxRepository(db);

  const provider = new BaileysProvider(sessionRepo);
  const dispatcher = new HttpDispatcher();

  startOutboxWriter(outboxRepo, configRepo);

  const authService = new AuthService(provider, outboxRepo);
  const messageService = new MessageService(provider);
  const webhookService = new WebhookService(configRepo);

  const server = await buildServer({ provider, apiKeyRepo, authService, messageService, webhookService });

  await provider.connect();
  const worker = new OutboxWorker(outboxRepo, configRepo, dispatcher);
  worker.start();

  await server.listen({ port: env.PORT, host: '0.0.0.0' });
  logger.info({ port: env.PORT }, 'Server started');

  const shutdown = async (): Promise<void> => {
    logger.info('Shutting down');
    worker.stop();
    await provider.disconnect();
    await server.close();
    process.exit(0);
  };

  process.once('SIGINT', () => void shutdown());
  process.once('SIGTERM', () => void shutdown());
}

main().catch((err: unknown) => {
  logger.error({ err }, 'Fatal startup error');
  process.exit(1);
});
