import { Router } from 'express';
import type { Request, Response } from 'express';
import { inputOf, validate } from '../../middleware/validate';
import { trackingCodeParams } from '../shipments/shipment.schemas';
import { createScanSchema } from './scan.schemas';
import type { CreateScanInput } from './scan.schemas';
import { scanService } from './scan.service';

export const scanRoutes = Router({ mergeParams: true });

scanRoutes.post(
  '/',
  validate({ params: trackingCodeParams, body: createScanSchema }),
  async (_req: Request, res: Response) => {
    const { trackingCode } = inputOf<{ trackingCode: string }>(res, 'params');
    const body = inputOf<CreateScanInput>(res, 'body');
    res.status(201).json(await scanService.record(trackingCode, body));
  },
);
