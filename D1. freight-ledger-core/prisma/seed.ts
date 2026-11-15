import { PrismaClient, AccountStatus, VoucherStatus, ChargeCategory } from '@prisma/client';

const prisma = new PrismaClient();

export async function seedDatabase(client: PrismaClient = prisma) {
  await client.chargeLineItem.deleteMany();
  await client.waybillVoucher.deleteMany();
  await client.settlementBatch.deleteMany();
  await client.carrierAccount.deleteMany();

  const maersk = await client.carrierAccount.create({
    data: {
      id: '11111111-1111-4111-8111-111111111101',
      scacCode: 'MAEU',
      legalName: 'Maersk Line Ocean Transport Ltd.',
      status: AccountStatus.ACTIVE,
      creditLimitCents: 500_000_00,
      settledTotalCents: 120_000_00,
      operatingRegion: 'EU_NORTH'
    }
  });

  const hapag = await client.carrierAccount.create({
    data: {
      id: '22222222-2222-4222-8222-222222222202',
      scacCode: 'HLCU',
      legalName: 'Hapag-Lloyd Container Linie GmbH',
      status: AccountStatus.ACTIVE,
      creditLimitCents: 150_000_00,
      settledTotalCents: 110_000_00,
      operatingRegion: 'TRANS_ATLANTIC'
    }
  });

  const oneLine = await client.carrierAccount.create({
    data: {
      id: '33333333-3333-4333-8333-333333333303',
      scacCode: 'ONEY',
      legalName: 'Ocean Network Express Pte. Ltd.',
      status: AccountStatus.ON_HOLD,
      creditLimitCents: 300_000_00,
      settledTotalCents: 50_000_00,
      operatingRegion: 'APAC_EAST'
    }
  });

  // Notice that several vessels arrive at the exact same berth window timestamp
  // (e.g., automated port authority batch EDI transmissions on the hour).
  const voucherSeeds = [
    {
      id: 'a0000000-0000-4000-8000-000000000001',
      waybillNumber: 'WB-2026-9001',
      carrierAccountId: maersk.id,
      vesselVoyage: 'MAERSK MC-KINNEY / 604E',
      originPortCode: 'CNSHA',
      destPortCode: 'NLRTM',
      status: VoucherStatus.APPROVED,
      subtotalCents: 1_850_000,
      approvedCents: 1_850_000,
      disputeHoldReason: null,
      expeditedRelease: true,
      berthArrivalAt: new Date('2026-03-10T14:00:00.000Z'),
      auditedAt: new Date('2026-03-11T09:00:00.000Z'),
      lines: [
        { category: ChargeCategory.LINEHAUL, description: '40HC Container Ocean Freight', quantity: 1, unitRateCents: 1_600_000, disputed: false },
        { category: ChargeCategory.DEMURRAGE, description: 'Terminal storage overrun (2 days)', quantity: 2, unitRateCents: 125_000, disputed: false }
      ]
    },
    {
      id: 'a0000000-0000-4000-8000-000000000002',
      waybillNumber: 'WB-2026-9002',
      carrierAccountId: maersk.id,
      vesselVoyage: 'MAERSK MC-KINNEY / 604E',
      originPortCode: 'CNSHA',
      destPortCode: 'NLRTM',
      status: VoucherStatus.APPROVED,
      subtotalCents: 2_100_000,
      approvedCents: 2_100_000,
      disputeHoldReason: null,
      expeditedRelease: false,
      berthArrivalAt: new Date('2026-03-08T08:00:00.000Z'),
      auditedAt: new Date('2026-03-09T11:30:00.000Z'),
      lines: [
        { category: ChargeCategory.LINEHAUL, description: '40HC Container Ocean Freight', quantity: 1, unitRateCents: 1_800_000, disputed: false },
        { category: ChargeCategory.FUEL_SURCHARGE, description: 'Low-sulphur BAF adjustment', quantity: 1, unitRateCents: 300_000, disputed: false }
      ]
    },
    {
      id: 'a0000000-0000-4000-8000-000000000003',
      waybillNumber: 'WB-2026-9003',
      carrierAccountId: maersk.id,
      vesselVoyage: 'MAERSK MC-KINNEY / 604E',
      originPortCode: 'CNNGB',
      destPortCode: 'NLRTM',
      status: VoucherStatus.DISPUTED,
      subtotalCents: 1_450_000,
      approvedCents: 1_200_000,
      disputeHoldReason: 'Unverified port congestion surcharge',
      expeditedRelease: false,
      berthArrivalAt: new Date('2026-03-08T08:00:00.000Z'),
      auditedAt: new Date('2026-03-09T12:15:00.000Z'),
      lines: [
        { category: ChargeCategory.LINEHAUL, description: '20GP Container Ocean Freight', quantity: 1, unitRateCents: 1_200_000, disputed: false },
        { category: ChargeCategory.PORT_CONGESTION, description: 'Rotterdam berth delay fee', quantity: 1, unitRateCents: 250_000, disputed: true }
      ]
    },
    {
      id: 'a0000000-0000-4000-8000-000000000004',
      waybillNumber: 'WB-2026-9004',
      carrierAccountId: hapag.id,
      vesselVoyage: 'AL JMELIYAH / 219W',
      originPortCode: 'DEHAM',
      destPortCode: 'USNYC',
      status: VoucherStatus.APPROVED,
      subtotalCents: 2_400_000,
      approvedCents: 2_400_000,
      disputeHoldReason: null,
      expeditedRelease: false,
      berthArrivalAt: new Date('2026-03-08T08:00:00.000Z'),
      auditedAt: new Date('2026-03-09T15:00:00.000Z'),
      lines: [
        { category: ChargeCategory.LINEHAUL, description: '40HC Trans-Atlantic Freight', quantity: 1, unitRateCents: 2_400_000, disputed: false }
      ]
    },
    {
      id: 'a0000000-0000-4000-8000-000000000005',
      waybillNumber: 'WB-2026-9005',
      carrierAccountId: hapag.id,
      vesselVoyage: 'AL JMELIYAH / 219W',
      originPortCode: 'DEHAM',
      destPortCode: 'USNYC',
      status: VoucherStatus.APPROVED,
      subtotalCents: 2_500_000,
      approvedCents: 2_500_000,
      disputeHoldReason: null,
      expeditedRelease: true,
      berthArrivalAt: new Date('2026-03-08T08:00:00.000Z'),
      auditedAt: new Date('2026-03-09T15:20:00.000Z'),
      lines: [
        { category: ChargeCategory.LINEHAUL, description: '40HC Trans-Atlantic Freight', quantity: 1, unitRateCents: 2_200_000, disputed: false },
        { category: ChargeCategory.DETENTION, description: 'Chassis detention (3 days)', quantity: 3, unitRateCents: 100_000, disputed: false }
      ]
    },
    {
      id: 'a0000000-0000-4000-8000-000000000006',
      waybillNumber: 'WB-2026-9006',
      carrierAccountId: oneLine.id,
      vesselVoyage: 'ONE INNOVATION / 012E',
      originPortCode: 'SGSIN',
      destPortCode: 'JPTYO',
      status: VoucherStatus.PENDING_AUDIT,
      subtotalCents: 980_000,
      approvedCents: 0,
      disputeHoldReason: null,
      expeditedRelease: false,
      berthArrivalAt: new Date('2026-03-05T18:30:00.000Z'),
      auditedAt: null,
      lines: [
        { category: ChargeCategory.LINEHAUL, description: '20GP Intra-Asia Freight', quantity: 1, unitRateCents: 980_000, disputed: false }
      ]
    },
    {
      id: 'a0000000-0000-4000-8000-000000000007',
      waybillNumber: 'WB-2026-9007',
      carrierAccountId: maersk.id,
      vesselVoyage: 'MAERSK EINDHOVEN / 511W',
      originPortCode: 'CNYTN',
      destPortCode: 'NLRTM',
      status: VoucherStatus.APPROVED,
      subtotalCents: 1_750_000,
      approvedCents: 1_750_000,
      disputeHoldReason: null,
      expeditedRelease: false,
      berthArrivalAt: new Date('2026-03-05T18:30:00.000Z'),
      auditedAt: new Date('2026-03-06T10:00:00.000Z'),
      lines: [
        { category: ChargeCategory.LINEHAUL, description: '40HC Container Ocean Freight', quantity: 1, unitRateCents: 1_750_000, disputed: false }
      ]
    },
    {
      id: 'a0000000-0000-4000-8000-000000000008',
      waybillNumber: 'WB-2026-9008',
      carrierAccountId: maersk.id,
      vesselVoyage: 'MAERSK EINDHOVEN / 511W',
      originPortCode: 'CNYTN',
      destPortCode: 'NLRTM',
      status: VoucherStatus.PENDING_AUDIT,
      subtotalCents: 1_320_000,
      approvedCents: 0,
      disputeHoldReason: null,
      expeditedRelease: false,
      berthArrivalAt: new Date('2026-03-02T06:00:00.000Z'),
      auditedAt: null,
      lines: [
        { category: ChargeCategory.LINEHAUL, description: '20GP Container Ocean Freight', quantity: 1, unitRateCents: 1_120_000, disputed: false },
        { category: ChargeCategory.CHASSIS_SPLIT, description: 'Off-dock terminal chassis split', quantity: 1, unitRateCents: 200_000, disputed: false }
      ]
    }
  ];

  for (const item of voucherSeeds) {
    const { lines, ...voucherData } = item;
    await client.waybillVoucher.create({
      data: {
        ...voucherData,
        lineItems: {
          create: lines.map((line) => ({
            ...line,
            totalAmountCents: line.quantity * line.unitRateCents
          }))
        }
      }
    });
  }
}

if (require.main === module) {
  seedDatabase()
    .then(async () => {
      console.log('Seed completed successfully.');
      await prisma.$disconnect();
    })
    .catch(async (err) => {
      console.error('Seed failed:', err);
      await prisma.$disconnect();
      process.exit(1);
    });
}
