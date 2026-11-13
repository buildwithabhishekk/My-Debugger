import { z } from 'zod';

export const SHIPMENT_STATUSES = [
  'CREATED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'EXCEPTION',
] as const;

export const SERVICE_LEVELS = ['STANDARD', 'EXPRESS', 'OVERNIGHT'] as const;

const hubCode = z.string().regex(/^[A-Z]{3}-\d{2}$/, 'Hub code must look like BLR-01');

const shipmentFields = z.object({
  customerRef: z.string().trim().min(1).max(64),
  recipientEmail: z.email(),
  originHub: hubCode,
  destinationHub: hubCode,
  serviceLevel: z.enum(SERVICE_LEVELS).default('STANDARD'),
  signatureRequired: z.boolean().default(false),
  weightGrams: z.number().int().positive().max(70_000),
});

export const createShipmentSchema = shipmentFields.refine(
  (value) => value.originHub !== value.destinationHub,
  { message: 'Origin and destination hubs must differ', path: ['destinationHub'] },
);

export const importShipmentsSchema = z.object({
  shipments: z.array(createShipmentSchema).min(1).max(500),
});

export const updateShipmentSchema = shipmentFields
  .omit({ originHub: true, weightGrams: true })
  .partial();

export const trackingCodeParams = z.object({
  trackingCode: z.string().regex(/^NL\d{10}$/, 'Tracking codes look like NL0000000000'),
});

export const listShipmentsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().min(1).optional(),
  status: z.enum(SHIPMENT_STATUSES).optional(),
  serviceLevel: z.enum(SERVICE_LEVELS).optional(),
});

export type CreateShipmentInput = z.output<typeof createShipmentSchema>;
export type UpdateShipmentInput = z.output<typeof updateShipmentSchema>;
export type ListShipmentsQuery = z.output<typeof listShipmentsQuerySchema>;
