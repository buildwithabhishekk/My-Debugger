import type { Server } from 'node:http';
import { logger } from '../lib/logger';

interface Stoppable {
  stop(): Promise<void>;
}

interface Disconnectable {
  $disconnect(): Promise<void>;
}

export interface ShutdownDeps {
  server: Server;
  worker: Stoppable;
  database: Disconnectable;
  timeoutMs: number;
}

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

export function registerShutdown(deps: ShutdownDeps): void {
  let shuttingDown = false;

  const shutdown = async (signal: NodeJS.Signals) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('shutdown signal received', { signal });

    const forceExit = setTimeout(() => {
      logger.error('graceful shutdown timed out, forcing exit', { timeoutMs: deps.timeoutMs });
      process.exit(1);
    }, deps.timeoutMs);
    forceExit.unref();

    try {
      await closeServer(deps.server);
      logger.info('http server closed');

      await deps.worker.stop();

      await deps.database.$disconnect();
      logger.info('database disconnected');

      logger.info('shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error('error during shutdown', { err });
      process.exit(1);
    }
  };

  process.on('SIGTERM', () => void shutdown('SIGTERM'));
  process.on('SIGINT', () => void shutdown('SIGINT'));
}
