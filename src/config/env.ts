import { z } from 'zod';

export const EnvSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DATA_DIR: z.string().min(1).default('/app/data'),
  WORKER_TICK_MS: z.coerce.number().int().positive().default(2000),
  WEBHOOK_MAX_RETRIES: z.coerce.number().int().nonnegative().default(5),
  WEBHOOK_BASE_DELAY_MS: z.coerce.number().int().positive().default(5000),
  WEBHOOK_MAX_DELAY_MS: z.coerce.number().int().positive().default(3_600_000),
  MEDIA_MAX_BYTES: z.coerce.number().int().positive().default(16 * 1024 * 1024),
  RATE_LIMIT_WRITE: z.coerce.number().int().positive().default(30),
  RATE_LIMIT_READ: z.coerce.number().int().positive().default(120),
  CORS_ORIGINS: z.string().default(''),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
});

export type Env = z.infer<typeof EnvSchema>;

const result = EnvSchema.safeParse(process.env);
if (!result.success) {
  console.error('Invalid environment variables:');
  console.error(JSON.stringify(result.error.format(), null, 2));
  process.exit(1);
}

export const env: Env = result.data;
