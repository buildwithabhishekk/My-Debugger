import { decodeCursor, encodeCursor } from '../../lib/cursor';
import { AppError, notFound } from '../../lib/errors';
import { toScanDto, toShipmentDto } from './shipment.dto';
import { shipmentRepository } from './shipment.repository';
import type {
  CreateShipmentInput,
  ListShipmentsQuery,
  UpdateShipmentInput,
} from './shipment.schemas';

export const shipmentService = {
  async create(input: CreateShipmentInput) {
    const shipment = await shipmentRepository.create(input);
    return toShipmentDto(shipment);
  },

  async importBatch(inputs: CreateShipmentInput[]) {
    const imported = await shipmentRepository.createMany(inputs);
    return { imported };
  },

  async list(query: ListShipmentsQuery) {
    const cursor = query.cursor ? decodeCursor(query.cursor) : undefined;
    const rows = await shipmentRepository.list(
      { status: query.status, serviceLevel: query.serviceLevel },
      cursor,
      query.limit,
    );

    const hasMore = rows.length > query.limit;
    const page = hasMore ? rows.slice(0, query.limit) : rows;
    const last = page[page.length - 1];

    return {
      data: page.map(toShipmentDto),
      page: {
        hasMore,
        nextCursor: hasMore && last ? encodeCursor({ createdAt: last.createdAt, id: last.id }) : null,
      },
    };
  },

  async get(trackingCode: string) {
    const shipment = await shipmentRepository.findWithScans(trackingCode);
    if (!shipment) throw notFound('Shipment');
    return { ...toShipmentDto(shipment), scans: shipment.scans.map(toScanDto) };
  },

  async update(trackingCode: string, input: UpdateShipmentInput) {
    const existing = await shipmentRepository.findByTrackingCode(trackingCode);
    if (!existing) throw notFound('Shipment');

    if (input.destinationHub && input.destinationHub === existing.originHub) {
      throw new AppError(422, 'INVALID_ROUTE', 'Origin and destination hubs must differ');
    }
    if (existing.status === 'DELIVERED') {
      throw new AppError(409, 'SHIPMENT_CLOSED', 'Delivered shipments can no longer be modified');
    }

    const updated = await shipmentRepository.update(existing.id, input);
    return toShipmentDto(updated);
  },

  async summary() {
    const byStatus = await shipmentRepository.countByStatus();
    const total = byStatus.reduce((sum, entry) => sum + entry.count, 0);
    return { total, byStatus };
  },
};
