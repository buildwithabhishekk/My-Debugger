import type { ScanEvent, Shipment } from '../../generated/prisma/client';

export function toShipmentDto(shipment: Shipment) {
  return {
    trackingCode: shipment.trackingCode,
    customerRef: shipment.customerRef,
    recipientEmail: shipment.recipientEmail,
    originHub: shipment.originHub,
    destinationHub: shipment.destinationHub,
    serviceLevel: shipment.serviceLevel,
    signatureRequired: shipment.signatureRequired,
    weightGrams: shipment.weightGrams,
    status: shipment.status,
    createdAt: shipment.createdAt,
    updatedAt: shipment.updatedAt,
  };
}

export function toScanDto(scan: ScanEvent) {
  return {
    type: scan.type,
    hubCode: scan.hubCode,
    scannedAt: scan.scannedAt,
    note: scan.note,
  };
}
