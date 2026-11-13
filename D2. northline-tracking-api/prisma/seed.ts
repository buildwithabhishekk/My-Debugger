import { PrismaPg } from '@prisma/adapter-pg';
import {
  PrismaClient,
  type Prisma,
  type ScanType,
  type ServiceLevel,
  type ShipmentStatus,
} from '../src/generated/prisma/client';

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

const HUBS = ['BLR-01', 'DEL-01', 'BOM-01', 'HYD-01', 'MAA-01', 'CCU-01', 'PNQ-01', 'LKO-01'] as const;

const code = (n: number) => `NL${String(n).padStart(10, '0')}`;

function routeFor(i: number): { originHub: string; destinationHub: string } {
  const originHub = HUBS[i % HUBS.length]!;
  let destinationHub = HUBS[(i * 3 + 1) % HUBS.length]!;
  if (destinationHub === originHub) destinationHub = HUBS[(i + 5) % HUBS.length]!;
  return { originHub, destinationHub };
}

function serviceLevelFor(i: number): ServiceLevel {
  if (i % 11 === 0) return 'OVERNIGHT';
  if (i % 5 === 0) return 'EXPRESS';
  return 'STANDARD';
}

function partnerBatch(firstNumber: number, size: number, importedAt: Date): Prisma.ShipmentCreateManyInput[] {
  return Array.from({ length: size }, (_, offset) => {
    const n = firstNumber + offset;
    return {
      trackingCode: code(n),
      customerRef: `PARTNER-${1000 + (n % 37)}`,
      recipientEmail: `recipient${n}@example.test`,
      ...routeFor(n),
      serviceLevel: serviceLevelFor(n),
      signatureRequired: n % 7 === 0,
      weightGrams: 500 + ((n * 137) % 20_000),
      status: 'CREATED' as ShipmentStatus,
      createdAt: importedAt,
    };
  });
}

interface FrontDeskShipment {
  n: number;
  serviceLevel: ServiceLevel;
  signatureRequired: boolean;
  status: ShipmentStatus;
  originHub: string;
  destinationHub: string;
  scans: ScanType[];
}

const FRONT_DESK: FrontDeskShipment[] = [
  { n: 20001, serviceLevel: 'OVERNIGHT', signatureRequired: true, status: 'IN_TRANSIT', originHub: 'DEL-01', destinationHub: 'BLR-01', scans: ['PICKED_UP', 'ARRIVED_HUB'] },
  { n: 20002, serviceLevel: 'EXPRESS', signatureRequired: false, status: 'IN_TRANSIT', originHub: 'BOM-01', destinationHub: 'HYD-01', scans: ['PICKED_UP', 'DEPARTED_HUB'] },
  { n: 20003, serviceLevel: 'STANDARD', signatureRequired: false, status: 'OUT_FOR_DELIVERY', originHub: 'MAA-01', destinationHub: 'BLR-01', scans: ['PICKED_UP', 'ARRIVED_HUB', 'OUT_FOR_DELIVERY'] },
  { n: 20004, serviceLevel: 'STANDARD', signatureRequired: false, status: 'OUT_FOR_DELIVERY', originHub: 'CCU-01', destinationHub: 'DEL-01', scans: ['PICKED_UP', 'ARRIVED_HUB', 'OUT_FOR_DELIVERY'] },
  { n: 20005, serviceLevel: 'STANDARD', signatureRequired: true, status: 'OUT_FOR_DELIVERY', originHub: 'PNQ-01', destinationHub: 'BOM-01', scans: ['PICKED_UP', 'ARRIVED_HUB', 'OUT_FOR_DELIVERY'] },
  { n: 20006, serviceLevel: 'STANDARD', signatureRequired: false, status: 'OUT_FOR_DELIVERY', originHub: 'LKO-01', destinationHub: 'DEL-01', scans: ['PICKED_UP', 'ARRIVED_HUB', 'OUT_FOR_DELIVERY'] },
  { n: 20007, serviceLevel: 'EXPRESS', signatureRequired: false, status: 'OUT_FOR_DELIVERY', originHub: 'HYD-01', destinationHub: 'MAA-01', scans: ['PICKED_UP', 'ARRIVED_HUB', 'OUT_FOR_DELIVERY'] },
  { n: 20008, serviceLevel: 'STANDARD', signatureRequired: false, status: 'OUT_FOR_DELIVERY', originHub: 'BLR-01', destinationHub: 'CCU-01', scans: ['PICKED_UP', 'ARRIVED_HUB', 'OUT_FOR_DELIVERY'] },
  { n: 20009, serviceLevel: 'STANDARD', signatureRequired: false, status: 'CREATED', originHub: 'DEL-01', destinationHub: 'LKO-01', scans: [] },
  { n: 20010, serviceLevel: 'STANDARD', signatureRequired: false, status: 'EXCEPTION', originHub: 'BOM-01', destinationHub: 'PNQ-01', scans: ['PICKED_UP', 'ARRIVED_HUB', 'OUT_FOR_DELIVERY', 'DELIVERY_FAILED'] },
];

async function main() {
  await prisma.notificationJob.deleteMany();
  await prisma.scanEvent.deleteMany();
  await prisma.shipment.deleteMany();

  const batches = [
    { first: 10001, importedAt: new Date('2026-01-12T06:00:00.000Z') },
    { first: 10031, importedAt: new Date('2026-01-12T14:00:00.000Z') },
    { first: 10061, importedAt: new Date('2026-01-13T06:00:00.000Z') },
  ];
  for (const batch of batches) {
    await prisma.shipment.createMany({ data: partnerBatch(batch.first, 30, batch.importedAt) });
  }

  const desk0 = new Date('2026-01-13T09:00:00.000Z').getTime();
  for (const [index, item] of FRONT_DESK.entries()) {
    const createdAt = new Date(desk0 + index * 17 * 60_000);
    const shipment = await prisma.shipment.create({
      data: {
        trackingCode: code(item.n),
        customerRef: `CUST-${4000 + index}`,
        recipientEmail: `recipient${item.n}@example.test`,
        originHub: item.originHub,
        destinationHub: item.destinationHub,
        serviceLevel: item.serviceLevel,
        signatureRequired: item.signatureRequired,
        weightGrams: 1_200 + index * 350,
        status: item.status,
        createdAt,
      },
    });

    for (const [scanIndex, type] of item.scans.entries()) {
      await prisma.scanEvent.create({
        data: {
          shipmentId: shipment.id,
          type,
          hubCode: scanIndex === 0 ? item.originHub : item.destinationHub,
          scannedAt: new Date(createdAt.getTime() + (scanIndex + 1) * 45 * 60_000),
        },
      });
    }
  }

  const total = await prisma.shipment.count();
  console.log(`seeded ${total} shipments`);
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
