import { prisma } from '../src/lib/prisma';

export async function resetDatabase() {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE "NotificationJob", "ScanEvent", "Shipment" RESTART IDENTITY CASCADE',
  );
}

let sequence = 0;

export function validShipmentPayload(overrides: Record<string, unknown> = {}) {
  return {
    customerRef: 'CUST-1',
    recipientEmail: 'jane@example.test',
    originHub: 'DEL-01',
    destinationHub: 'BLR-01',
    weightGrams: 2500,
    ...overrides,
  };
}

export async function insertShipment(
  overrides: Partial<Parameters<typeof prisma.shipment.create>[0]['data']> = {},
) {
  sequence += 1;
  return prisma.shipment.create({
    data: {
      trackingCode: `NL${String(900_000 + sequence).padStart(10, '0')}`,
      customerRef: `CUST-${sequence}`,
      recipientEmail: `user${sequence}@example.test`,
      originHub: 'DEL-01',
      destinationHub: 'BLR-01',
      weightGrams: 1000,
      ...overrides,
    },
  });
}
