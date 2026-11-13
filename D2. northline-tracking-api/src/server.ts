import { createApp } from './app';
import { env } from './config/env';
import { registerShutdown } from './lifecycle/shutdown';
import { logger } from './lib/logger';
import { prisma } from './lib/prisma';
import { SimulatedEmailGateway } from './modules/notifications/email-gateway';
import { NotificationWorker } from './modules/notifications/notification.worker';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info('server listening', { port: env.PORT, env: env.NODE_ENV });
});

const worker = new NotificationWorker(new SimulatedEmailGateway(env.EMAIL_GATEWAY_LATENCY_MS), {
  pollMs: env.NOTIFICATION_POLL_MS,
  batchSize: env.NOTIFICATION_BATCH_SIZE,
  maxAttempts: env.NOTIFICATION_MAX_ATTEMPTS,
});
worker.start();

registerShutdown({
  server,
  worker,
  database: prisma,
  timeoutMs: env.SHUTDOWN_TIMEOUT_MS,
});
