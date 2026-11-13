import type { Prisma } from '../../generated/prisma/client';
import { prisma } from '../../lib/prisma';
import type { ShipmentCursor } from '../../lib/cursor';
import { generateTrackingCode } from '../../lib/tracking-code';
import type { CreateShipmentInput, UpdateShipmentInput } from './shipment.schemas';

export interface ListFilters {
  status?: Prisma.ShipmentWhereInput['status'];
  serviceLevel?: Prisma.ShipmentWhereInput['serviceLevel'];
}

export const shipmentRepository = {
  create(input: CreateShipmentInput) {
    return prisma.shipment.create({
      data: { ...input, trackingCode: generateTrackingCode() },
    });
  },

  async createMany(inputs: CreateShipmentInput[]) {
    const result = await prisma.shipment.createMany({
      data: inputs.map((input) => ({ ...input, trackingCode: generateTrackingCode() })),
    });
    return result.count;
  },

  findByTrackingCode(trackingCode: string) {
    return prisma.shipment.findUnique({ where: { trackingCode } });
  },

  findWithScans(trackingCode: string) {
    return prisma.shipment.findUnique({
      where: { trackingCode },
      include: { scans: { orderBy: { scannedAt: 'asc' } } },
    });
  },

  update(id: string, data: UpdateShipmentInput) {
    return prisma.shipment.update({ where: { id }, data });
  },

  list(filters: ListFilters, cursor: ShipmentCursor | undefined, limit: number) {
    return prisma.shipment.findMany({
      where: {
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.serviceLevel ? { serviceLevel: filters.serviceLevel } : {}),
        ...(cursor ? { createdAt: { lt: cursor.createdAt } } : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });
  },

  async countByStatus() {
    const groups = await prisma.shipment.groupBy({
      by: ['status'],
      _count: { _all: true },
    });
    return groups.map((group) => ({ status: group.status, count: group._count._all }));
  },
};
