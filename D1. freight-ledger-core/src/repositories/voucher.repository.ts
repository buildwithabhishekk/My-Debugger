import { Prisma, PrismaClient, VoucherStatus } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { LedgerFeedCursor } from '../utils/cursor.js';

export interface VoucherFeedFilter {
  carrierScac?: string;
  status?: VoucherStatus;
  includeDisputed: boolean;
  expeditedOnly: boolean;
  limit: number;
  cursor?: LedgerFeedCursor;
}

export class VoucherRepository {
  constructor(private readonly db: PrismaClient = prisma) {}

  async findFeedPage(filter: VoucherFeedFilter) {
    const where: Prisma.WaybillVoucherWhereInput = {};

    if (filter.carrierScac) {
      where.carrierAccount = {
        scacCode: filter.carrierScac
      };
    }

    if (filter.status) {
      where.status = filter.status;
    } else if (!filter.includeDisputed) {
      where.status = {
        not: VoucherStatus.DISPUTED
      };
    }

    if (filter.expeditedOnly) {
      where.expeditedRelease = true;
    }

    const rows = await this.db.waybillVoucher.findMany({
      where,
      take: filter.limit + 1,
      ...(filter.cursor
        ? {
            skip: 1,
            cursor: {
              id: filter.cursor.id
            }
          }
        : {}),
      orderBy: [
        { berthArrivalAt: 'desc' },
        { id: 'asc' }
      ],
      include: {
        carrierAccount: {
          select: {
            id: true,
            scacCode: true,
            legalName: true,
            operatingRegion: true
          }
        },
        lineItems: {
          orderBy: { createdAt: 'asc' }
        }
      }
    });

    return rows;
  }

  async findByIdWithDetails(voucherId: string) {
    return this.db.waybillVoucher.findUnique({
      where: { id: voucherId },
      include: {
        carrierAccount: true,
        lineItems: {
          orderBy: { createdAt: 'asc' }
        },
        settlementBatch: true
      }
    });
  }

  async applyAuditUpdate(
    voucherId: string,
    updatePayload: {
      status: VoucherStatus;
      approvedCents: number;
      disputeHoldReason?: string | null;
      reviewerNotes?: string | null;
      expeditedRelease?: boolean;
      auditedAt: Date;
    },
    flaggedLineItemIds?: string[]
  ) {
    return this.db.$transaction(async (tx) => {
      if (flaggedLineItemIds !== undefined) {
        await tx.chargeLineItem.updateMany({
          where: { voucherId },
          data: { disputed: false }
        });

        if (flaggedLineItemIds.length > 0) {
          await tx.chargeLineItem.updateMany({
            where: {
              voucherId,
              id: { in: flaggedLineItemIds }
            },
            data: { disputed: true }
          });
        }
      }

      return tx.waybillVoucher.update({
        where: { id: voucherId },
        data: {
          status: updatePayload.status,
          approvedCents: updatePayload.approvedCents,
          disputeHoldReason: updatePayload.disputeHoldReason,
          reviewerNotes: updatePayload.reviewerNotes,
          expeditedRelease: updatePayload.expeditedRelease,
          auditedAt: updatePayload.auditedAt
        },
        include: {
          carrierAccount: {
            select: {
              id: true,
              scacCode: true,
              legalName: true,
              operatingRegion: true
            }
          },
          lineItems: {
            orderBy: { createdAt: 'asc' }
          }
        }
      });
    });
  }
}
