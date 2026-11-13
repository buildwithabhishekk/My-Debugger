import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
  NOTIFICATION_POLL_MS: z.coerce.number().int().positive().default(2_000),
  NOTIFICATION_BATCH_SIZE: z.coerce.number().int().positive().default(10),
  NOTIFICATION_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
  EMAIL_GATEWAY_LATENCY_MS: z.coerce.number().int().min(0).default(2_500),
});

export type Env = z.infer<typeof envSchema>;

export const env: Env = envSchema.parse(process.env);
