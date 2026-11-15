import { z } from 'zod';
import { VoucherStatus } from '@prisma/client';

export const voucherFeedQuerySchema = z.object({
  carrierScac: z
    .string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(12)
    .optional(),
  status: z.nativeEnum(VoucherStatus).optional(),
  includeDisputed: z.coerce.boolean().default(true),
  expeditedOnly: z.coerce.boolean().default(false),
  limit: z.coerce.number().int().min(1).max(50).default(10),
  cursor: z.string().trim().min(1).optional()
});

export type VoucherFeedQuery = z.infer<typeof voucherFeedQuerySchema>;

export const voucherIdParamSchema = z.object({
  voucherId: z.string().uuid('voucherId must be a valid UUID')
});

export const auditDecisionBodySchema = z
  .object({
    decision: z.enum(['APPROVE', 'DISPUTE', 'CLEAR_DISPUTE']),
    approvedCents: z.number().int().nonnegative().optional(),
    disputeHoldReason: z.string().trim().min(4).max(255).nullable().optional(),
    reviewerNotes: z.string().trim().max(1000).nullable().optional(),
    expeditedRelease: z.boolean().optional(),
    flaggedLineItemIds: z.array(z.string().uuid()).optional()
  })
  .superRefine((data, ctx) => {
    if (data.decision === 'DISPUTE' && !data.disputeHoldReason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['disputeHoldReason'],
        message: 'disputeHoldReason is required when marking a voucher as DISPUTED'
      });
    }
  });

export type AuditDecisionInput = z.infer<typeof auditDecisionBodySchema>;

export const createSettlementBatchSchema = z.object({
  batchReference: z
    .string()
    .trim()
    .min(6)
    .max(64)
    .regex(/^[A-Z0-9-]+$/, 'batchReference must contain only uppercase letters, numbers, and hyphens'),
  carrierScac: z.string().trim().toUpperCase().min(2).max(12),
  voucherIds: z.array(z.string().uuid()).min(1).max(25),
  initiatedBy: z.string().trim().min(3).max(80)
});

export type CreateSettlementBatchInput = z.infer<typeof createSettlementBatchSchema>;
