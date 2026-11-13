import type { Request, Response } from 'express';
import { inputOf } from '../../middleware/validate';
import { shipmentService } from './shipment.service';
import type {
  CreateShipmentInput,
  ListShipmentsQuery,
  UpdateShipmentInput,
} from './shipment.schemas';

type TrackingParams = { trackingCode: string };

export const shipmentController = {
  async create(_req: Request, res: Response) {
    const body = inputOf<CreateShipmentInput>(res, 'body');
    res.status(201).json(await shipmentService.create(body));
  },

  async importBatch(_req: Request, res: Response) {
    const body = inputOf<{ shipments: CreateShipmentInput[] }>(res, 'body');
    res.status(201).json(await shipmentService.importBatch(body.shipments));
  },

  async list(_req: Request, res: Response) {
    const query = inputOf<ListShipmentsQuery>(res, 'query');
    res.json(await shipmentService.list(query));
  },

  async get(_req: Request, res: Response) {
    const { trackingCode } = inputOf<TrackingParams>(res, 'params');
    res.json(await shipmentService.get(trackingCode));
  },

  async update(_req: Request, res: Response) {
    const { trackingCode } = inputOf<TrackingParams>(res, 'params');
    const body = inputOf<UpdateShipmentInput>(res, 'body');
    res.json(await shipmentService.update(trackingCode, body));
  },

  async summary(_req: Request, res: Response) {
    res.json(await shipmentService.summary());
  },
};
