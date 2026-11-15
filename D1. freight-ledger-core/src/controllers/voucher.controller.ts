import { Request, Response } from 'express';
import { VoucherService } from '../services/voucher.service.js';
import { SettlementService } from '../services/settlement.service.js';
import {
  AuditDecisionInput,
  CreateSettlementBatchInput,
  VoucherFeedQuery
} from '../schemas/voucher.schemas.js';

export class VoucherController {
  constructor(
    private readonly voucherService: VoucherService = new VoucherService(),
    private readonly settlementService: SettlementService = new SettlementService()
  ) {}

  listVouchers = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as VoucherFeedQuery;
    const result = await this.voucherService.listVoucherFeed(query);
    res.status(200).json({
      data: result.items,
      pageInfo: result.pageInfo,
      requestId: req.requestId
    });
  };

  getVoucher = async (req: Request, res: Response): Promise<void> => {
    const { voucherId } = req.params as { voucherId: string };
    const voucher = await this.voucherService.getVoucherById(voucherId);
    res.status(200).json({
      data: voucher,
      requestId: req.requestId
    });
  };

  auditVoucher = async (req: Request, res: Response): Promise<void> => {
    const { voucherId } = req.params as { voucherId: string };
    const body = req.body as AuditDecisionInput;
    const updated = await this.voucherService.recordAuditDecision(voucherId, body);
    res.status(200).json({
      data: updated,
      requestId: req.requestId
    });
  };

  createSettlementBatch = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as CreateSettlementBatchInput;
    const batch = await this.settlementService.executeSettlementBatch(body);
    res.status(201).json({
      data: batch,
      requestId: req.requestId
    });
  };
}
