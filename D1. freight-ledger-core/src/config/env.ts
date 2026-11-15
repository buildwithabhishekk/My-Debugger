import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4020),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  INTERNAL_OPS_TOKEN: z.string().min(8).default('ops-secret-token-2026'),
  SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(10000)
});

export type AppEnv = z.infer<typeof envSchema>;

export const env: AppEnv = envSchema.parse({
  NODE_ENV: process.env.NODE_ENV,
  PORT: process.env.PORT,
  DATABASE_URL:
    process.env.DATABASE_URL ??
    'postgresql://ledger_admin:ledger_dev_password@localhost:5439/freight_ledger_db?schema=public',
  INTERNAL_OPS_TOKEN: process.env.INTERNAL_OPS_TOKEN,
  SHUTDOWN_TIMEOUT_MS: process.env.SHUTDOWN_TIMEOUT_MS
});
