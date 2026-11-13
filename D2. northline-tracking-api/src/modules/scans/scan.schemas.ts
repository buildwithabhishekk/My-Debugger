import { z } from 'zod';

export const SCAN_TYPES = [
  'PICKED_UP',
  'ARRIVED_HUB',
  'DEPARTED_HUB',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
] as const;

export const createScanSchema = z.object({
  type: z.enum(SCAN_TYPES),
  hubCode: z.string().regex(/^[A-Z]{3}-\d{2}$/, 'Hub code must look like BLR-01'),
  scannedAt: z.coerce.date().optional(),
  note: z.string().trim().max(280).optional(),
});

export type CreateScanInput = z.output<typeof createScanSchema>;
