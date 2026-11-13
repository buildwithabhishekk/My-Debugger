import type { NotificationKind, ShipmentStatus } from '../../generated/prisma/client';
import { AppError, notFound } from '../../lib/errors';
import { prisma } from '../../lib/prisma';
import { toScanDto } from '../shipments/shipment.dto';
import type { CreateScanInput } from './scan.schemas';

const STATUS_BY_SCAN: Record<CreateScanInput['type'], ShipmentStatus> = {
  PICKED_UP: 'IN_TRANSIT',
  ARRIVED_HUB: 'IN_TRANSIT',
  DEPARTED_HUB: 'IN_TRANSIT',
  OUT_FOR_DELIVERY: 'OUT_FOR_DELIVERY',
  DELIVERED: 'DELIVERED',
  DELIVERY_FAILED: 'EXCEPTION',
};

const NOTIFICATION_BY_SCAN: Partial<Record<CreateScanInput['type'], NotificationKind>> = {
  DELIVERED: 'DELIVERED',
  DELIVERY_FAILED: 'DELIVERY_FAILED',
};

export const scanService = {
  async record(trackingCode: string, input: CreateScanInput) {
    const scan = await prisma.$transaction(async (tx) => {
      const shipment = await tx.shipment.findUnique({ where: { trackingCode } });
      if (!shipment) throw notFound('Shipment');
      if (shipment.status === 'DELIVERED') {
        throw new AppError(409, 'SHIPMENT_CLOSED', 'Delivered shipments accept no further scans');
      }

      const created = await tx.scanEvent.create({
        data: {
          shipmentId: shipment.id,
          type: input.type,
          hubCode: input.hubCode,
          scannedAt: input.scannedAt ?? new Date(),
          note: input.note,
        },
      });

      await tx.shipment.update({
        where: { id: shipment.id },
        data: { status: STATUS_BY_SCAN[input.type] },
      });

      const kind = NOTIFICATION_BY_SCAN[input.type];
      if (kind) {
        await tx.notificationJob.create({
          data: { shipmentId: shipment.id, kind, recipientEmail: shipment.recipientEmail },
        });
      }

      return created;
    });

    return toScanDto(scan);
  },
};
