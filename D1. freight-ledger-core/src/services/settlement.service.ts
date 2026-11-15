import { AccountStatus, BatchStatus, PrismaClient, VoucherStatus } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { CreateSettlementBatchInput } from '../schemas/voucher.schemas.js';
import {
  CreditCeilingExceededError,
  LedgerStateConflictError,
  ResourceNotFoundError
} from '../errors/domain-errors.js';

export class SettlementService {
  constructor(private readonly db: PrismaClient = prisma) {}

  async executeSettlementBatch(input: CreateSettlementBatchInput) {
    const carrier = await this.db.carrierAccount.findUnique({
      where: { scacCode: input.carrierScac }
    });

    if (!carrier) {
      throw new ResourceNotFoundError('CarrierAccount', input.carrierScac);
    }

    if (carrier.status !== AccountStatus.ACTIVE) {
      throw new LedgerStateConflictError(
        `Carrier account ${carrier.scacCode} is not eligible for settlement in status ${carrier.status}`,
        {
          scacCode: carrier.scacCode,
          accountStatus: carrier.status
        }
      );
    }

    const existingBatch = await this.db.settlementBatch.findUnique({
      where: { batchReference: input.batchReference }
    });

    if (existingBatch) {
      throw new LedgerStateConflictError(
        `Settlement batch '${input.batchReference}' already exists`,
        {
          batchReference: input.batchReference,
          batchId: existingBatch.id
        }
      );
    }

    const uniqueVoucherIds = Array.from(new Set(input.voucherIds));

    const vouchers = await this.db.waybillVoucher.findMany({
      where: {
        id: { in: uniqueVoucherIds }
      },
      orderBy: { berthArrivalAt: 'asc' }
    });

    if (vouchers.length !== uniqueVoucherIds.length) {
      const foundIds = new Set(vouchers.map((v) => v.id));
      const missingIds = uniqueVoucherIds.filter((id) => !foundIds.has(id));
      throw new ResourceNotFoundError('WaybillVoucher', missingIds.join(', '));
    }

    for (const voucher of vouchers) {
      if (voucher.carrierAccountId !== carrier.id) {
        throw new LedgerStateConflictError(
          `Voucher ${voucher.waybillNumber} does not belong to carrier ${carrier.scacCode}`,
          {
            waybillNumber: voucher.waybillNumber,
            voucherId: voucher.id,
            carrierScac: carrier.scacCode
          }
        );
      }

      if (voucher.status !== VoucherStatus.APPROVED) {
        throw new LedgerStateConflictError(
          `Voucher ${voucher.waybillNumber} is in status ${voucher.status} and cannot be settled`,
          {
            waybillNumber: voucher.waybillNumber,
            voucherId: voucher.id,
            status: voucher.status
          }
        );
      }

      if (voucher.disputeHoldReason !== null) {
        throw new LedgerStateConflictError(
          `Voucher ${voucher.waybillNumber} still carries an active dispute hold reason`,
          {
            waybillNumber: voucher.waybillNumber,
            voucherId: voucher.id,
            disputeHoldReason: voucher.disputeHoldReason
          }
        );
      }
    }

    const batchTotalCents = vouchers.reduce((sum, v) => sum + v.approvedCents, 0);
    const projectedSettledTotal = carrier.settledTotalCents + batchTotalCents;

    if (projectedSettledTotal > carrier.creditLimitCents) {
      throw new CreditCeilingExceededError(
        carrier.scacCode,
        projectedSettledTotal,
        carrier.creditLimitCents
      );
    }

    const now = new Date();

    const completedBatch = await this.db.$transaction(async (tx) => {
      const createdBatch = await tx.settlementBatch.create({
        data: {
          batchReference: input.batchReference,
          carrierAccountId: carrier.id,
          status: BatchStatus.COMPLETED,
          totalPayoutCents: batchTotalCents,
          voucherCount: vouchers.length,
          initiatedBy: input.initiatedBy,
          completedAt: now
        }
      });

      await tx.waybillVoucher.updateMany({
        where: {
          id: { in: uniqueVoucherIds }
        },
        data: {
          status: VoucherStatus.SETTLED,
          settledAt: now,
          settlementBatchId: createdBatch.id
        }
      });

      await tx.carrierAccount.update({
        where: { id: carrier.id },
        data: {
          settledTotalCents: {
            increment: batchTotalCents
          }
        }
      });

      return tx.settlementBatch.findUniqueOrThrow({
        where: { id: createdBatch.id },
        include: {
          carrierAccount: true,
          vouchers: {
            orderBy: { waybillNumber: 'asc' }
          }
        }
      });
    });

    return completedBatch;
  }
}
