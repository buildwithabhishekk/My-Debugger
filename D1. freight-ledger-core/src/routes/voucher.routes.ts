import { Router } from 'express';
import { VoucherController } from '../controllers/voucher.controller.js';
import { validateRequest } from '../middleware/validate-request.js';
import {
  auditDecisionBodySchema,
  createSettlementBatchSchema,
  voucherFeedQuerySchema,
  voucherIdParamSchema
} from '../schemas/voucher.schemas.js';

export function createVoucherRouter(controller: VoucherController = new VoucherController()): Router {
  const router = Router();

  router.get(
    '/vouchers',
    validateRequest({ query: voucherFeedQuerySchema }),
    controller.listVouchers
  );

  router.get(
    '/vouchers/:voucherId',
    validateRequest({ params: voucherIdParamSchema }),
    controller.getVoucher
  );

  router.patch(
    '/vouchers/:voucherId/audit',
    validateRequest({
      params: voucherIdParamSchema,
      body: auditDecisionBodySchema
    }),
    controller.auditVoucher
  );

  router.post(
    '/settlement-batches',
    validateRequest({ body: createSettlementBatchSchema }),
    controller.createSettlementBatch
  );

  return router;
}
