import { VoucherStatus } from '@prisma/client';
import { VoucherRepository } from '../repositories/voucher.repository.js';
import { AuditDecisionInput, VoucherFeedQuery } from '../schemas/voucher.schemas.js';
import { decodeLedgerCursor, encodeLedgerCursor } from '../utils/cursor.js';
import {
  LedgerStateConflictError,
  PayloadValidationError,
  ResourceNotFoundError
} from '../errors/domain-errors.js';

export class VoucherService {
  constructor(private readonly voucherRepo: VoucherRepository = new VoucherRepository()) {}

  async listVoucherFeed(query: VoucherFeedQuery) {
    const decodedCursor = query.cursor ? decodeLedgerCursor(query.cursor) : undefined;

    const records = await this.voucherRepo.findFeedPage({
      carrierScac: query.carrierScac,
      status: query.status,
      includeDisputed: query.includeDisputed,
      expeditedOnly: query.expeditedOnly,
      limit: query.limit,
      cursor: decodedCursor
    });

    const hasNextPage = records.length > query.limit;
    const items = hasNextPage ? records.slice(0, query.limit) : records;

    const lastItem = items.length > 0 ? items[items.length - 1] : null;
    const nextCursor =
      hasNextPage && lastItem
        ? encodeLedgerCursor({
            berthArrivalAt: lastItem.berthArrivalAt.toISOString(),
            id: lastItem.id
          })
        : null;

    return {
      items: items.map((item) => ({
        id: item.id,
        waybillNumber: item.waybillNumber,
        vesselVoyage: item.vesselVoyage,
        originPortCode: item.originPortCode,
        destPortCode: item.destPortCode,
        status: item.status,
        subtotalCents: item.subtotalCents,
        approvedCents: item.approvedCents,
        disputeHoldReason: item.disputeHoldReason,
        reviewerNotes: item.reviewerNotes,
        expeditedRelease: item.expeditedRelease,
        berthArrivalAt: item.berthArrivalAt.toISOString(),
        auditedAt: item.auditedAt ? item.auditedAt.toISOString() : null,
        settledAt: item.settledAt ? item.settledAt.toISOString() : null,
        carrier: item.carrierAccount,
        lineItems: item.lineItems
      })),
      pageInfo: {
        limit: query.limit,
        hasNextPage,
        nextCursor
      }
    };
  }

  async getVoucherById(voucherId: string) {
    const voucher = await this.voucherRepo.findByIdWithDetails(voucherId);
    if (!voucher) {
      throw new ResourceNotFoundError('WaybillVoucher', voucherId);
    }
    return voucher;
  }

  async recordAuditDecision(voucherId: string, input: AuditDecisionInput) {
    const existing = await this.voucherRepo.findByIdWithDetails(voucherId);
    if (!existing) {
      throw new ResourceNotFoundError('WaybillVoucher', voucherId);
    }

    if (existing.status === VoucherStatus.SETTLED || existing.status === VoucherStatus.VOIDED) {
      throw new LedgerStateConflictError(
        `Cannot modify audit state for voucher in terminal status ${existing.status}`,
        {
          voucherId,
          currentStatus: existing.status
        }
      );
    }

    if (input.flaggedLineItemIds && input.flaggedLineItemIds.length > 0) {
      const validLineIds = new Set(existing.lineItems.map((li) => li.id));
      const unknownIds = input.flaggedLineItemIds.filter((id) => !validLineIds.has(id));
      if (unknownIds.length > 0) {
        throw new PayloadValidationError('One or more flaggedLineItemIds do not belong to voucher', {
          unknownIds
        });
      }
    }

    let targetStatus: VoucherStatus;
    let resolvedApprovedCents = input.approvedCents ?? existing.subtotalCents;
    let resolvedHoldReason: string | null | undefined = input.disputeHoldReason;
    let flaggedIdsForTx = input.flaggedLineItemIds;

    if (input.decision === 'APPROVE') {
      targetStatus = VoucherStatus.APPROVED;
      resolvedHoldReason = null;
      flaggedIdsForTx = [];
    } else if (input.decision === 'DISPUTE') {
      targetStatus = VoucherStatus.DISPUTED;
      if (input.approvedCents === undefined && input.flaggedLineItemIds) {
        const disputedSet = new Set(input.flaggedLineItemIds);
        resolvedApprovedCents = existing.lineItems
          .filter((li) => !disputedSet.has(li.id))
          .reduce((acc, li) => acc + li.totalAmountCents, 0);
      }
    } else {
      // CLEAR_DISPUTE transitions a disputed voucher back to APPROVED
      if (existing.status !== VoucherStatus.DISPUTED) {
        throw new LedgerStateConflictError(
          'CLEAR_DISPUTE can only be applied to vouchers currently in DISPUTED status',
          {
            voucherId,
            currentStatus: existing.status
          }
        );
      }
      targetStatus = VoucherStatus.APPROVED;
      resolvedApprovedCents = input.approvedCents ?? existing.subtotalCents;
      resolvedHoldReason = null;
      flaggedIdsForTx = [];
    }

    if (resolvedApprovedCents > existing.subtotalCents) {
      throw new PayloadValidationError('approvedCents cannot exceed voucher subtotalCents', {
        approvedCents: resolvedApprovedCents,
        subtotalCents: existing.subtotalCents
      });
    }

    return this.voucherRepo.applyAuditUpdate(
      voucherId,
      {
        status: targetStatus,
        approvedCents: resolvedApprovedCents,
        disputeHoldReason: resolvedHoldReason,
        reviewerNotes: input.reviewerNotes,
        expeditedRelease: input.expeditedRelease,
        auditedAt: new Date()
      },
      flaggedIdsForTx
    );
  }
}
