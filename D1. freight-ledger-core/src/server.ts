import http from 'node:http';
import { buildApp } from './app.js';
import { env } from './config/env.js';
import { prisma } from './db/prisma.js';

const app = buildApp();
const server = http.createServer(app);

let isShuttingDown = false;

async function startServer(): Promise<void> {
  await prisma.$connect();

  server.listen(env.PORT, () => {
    console.log(
      JSON.stringify({
        level: 'info',
        msg: 'Freight Ledger Core HTTP server listening',
        port: env.PORT,
        env: env.NODE_ENV
      })
    );
  });
}

async function handleShutdown(signal: NodeJS.Signals): Promise<void> {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;

  console.log(
    JSON.stringify({
      level: 'info',
      msg: `Received ${signal}, initiating graceful shutdown`
    })
  );

  const forceExitTimer = setTimeout(() => {
    console.error(
      JSON.stringify({
        level: 'error',
        msg: 'Graceful shutdown timed out; forcing exit'
      })
    );
    process.exit(1);
  }, env.SHUTDOWN_TIMEOUT_MS);

  forceExitTimer.unref();

  server.close(async () => {
    await prisma.$disconnect();
    console.log(
      JSON.stringify({
        level: 'info',
        msg: 'HTTP server and database pool closed cleanly'
      })
    );
    process.exit(0);
  });
}

process.on('SIGTERM', () => {
  void handleShutdown('SIGTERM');
});

process.on('SIGINT', () => {
  void handleShutdown('SIGINT');
});

startServer().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
