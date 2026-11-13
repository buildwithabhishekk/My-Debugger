import express from 'express';
import { errorHandler } from './middleware/error-handler';
import { routeNotFound } from './middleware/not-found';
import { requestId } from './middleware/request-id';
import { requestLogger } from './middleware/request-logger';
import { scanRoutes } from './modules/scans/scan.routes';
import { shipmentRoutes } from './modules/shipments/shipment.routes';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(requestId);
  app.use(requestLogger);
  app.use(express.json({ limit: '1mb' }));

  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/v1/shipments/:trackingCode/scans', scanRoutes);
  app.use('/v1/shipments', shipmentRoutes);

  app.use(routeNotFound);
  app.use(errorHandler);

  return app;
}
