import express, { Express } from 'express';
import { requestContextMiddleware } from './middleware/request-context.js';
import { createVoucherRouter } from './routes/voucher.routes.js';
import { globalErrorHandler, notFoundMiddleware } from './middleware/error-handler.js';

export function buildApp(): Express {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestContextMiddleware);
  app.use(express.json({ limit: '256kb' }));

  app.get('/healthz', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'freight-ledger-core',
      timestamp: new Date().toISOString()
    });
  });

  app.use('/api/v1/ledger', createVoucherRouter());

  app.use(notFoundMiddleware);
  app.use(globalErrorHandler);

  return app;
}
