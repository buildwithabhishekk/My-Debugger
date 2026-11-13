import { Router } from 'express';
import { validate } from '../../middleware/validate';
import { shipmentController } from './shipment.controller';
import {
  createShipmentSchema,
  importShipmentsSchema,
  listShipmentsQuerySchema,
  trackingCodeParams,
  updateShipmentSchema,
} from './shipment.schemas';

export const shipmentRoutes = Router();

shipmentRoutes.get('/', validate({ query: listShipmentsQuerySchema }), shipmentController.list);
shipmentRoutes.get('/summary', shipmentController.summary);
shipmentRoutes.post('/', validate({ body: createShipmentSchema }), shipmentController.create);
shipmentRoutes.post(
  '/import',
  validate({ body: importShipmentsSchema }),
  shipmentController.importBatch,
);
shipmentRoutes.get(
  '/:trackingCode',
  validate({ params: trackingCodeParams }),
  shipmentController.get,
);
shipmentRoutes.patch(
  '/:trackingCode',
  validate({ params: trackingCodeParams, body: updateShipmentSchema }),
  shipmentController.update,
);
