import { defineConfig } from 'vitest/config';

try {
  process.loadEnvFile('.env');
} catch {
  // .env is optional when variables are already present in the environment
}

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ?? 'postgresql://northline:northline@localhost:5432/northline_test';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/global-setup.ts'],
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: testDatabaseUrl,
      EMAIL_GATEWAY_LATENCY_MS: '0',
    },
  },
});
