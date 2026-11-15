import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { buildApp } from '../src/app.js';
import { prisma } from '../src/db/prisma.js';
import { seedDatabase } from '../prisma/seed.js';

const app = buildApp();

describe('Freight Ledger Core — Integration Suite', () => {
  beforeAll(async () => {
    await prisma.$connect();
  });

  beforeEach(async () => {
    await seedDatabase(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('GET /healthz returns service health status', async () => {
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
  });

  it('GET /api/v1/ledger/vouchers returns default feed page', async () => {
    const res = await request(app).get('/api/v1/ledger/vouchers');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.data.length).toBe(8);
    expect(res.body.pageInfo.hasNextPage).toBe(false);
  });

  it('PATCH /api/v1/ledger/vouchers/:voucherId/audit marks a pending voucher as DISPUTED', async () => {
    const voucherId = 'a0000000-0000-4000-8000-000000000008';
    const res = await request(app)
      .patch(`/api/v1/ledger/vouchers/${voucherId}/audit`)
      .send({
        decision: 'DISPUTE',
        disputeHoldReason: 'Off-dock chassis split documentation missing',
        reviewerNotes: 'Requested terminal gate-out EIR receipt from carrier'
      });

    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('DISPUTED');
    expect(res.body.data.disputeHoldReason).toBe('Off-dock chassis split documentation missing');
  });

  it('POST /api/v1/ledger/settlement-batches settles approved Maersk vouchers within credit ceiling', async () => {
    const res = await request(app)
      .post('/api/v1/ledger/settlement-batches')
      .send({
        batchReference: 'BATCH-MAEU-20260312-01',
        carrierScac: 'MAEU',
        voucherIds: [
          'a0000000-0000-4000-8000-000000000001',
          'a0000000-0000-4000-8000-000000000002'
        ],
        initiatedBy: 'treasury-bot@portledger.internal'
      });

    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('COMPLETED');
    expect(res.body.data.totalPayoutCents).toBe(3_950_000);
    expect(res.body.data.voucherCount).toBe(2);
  });
});
