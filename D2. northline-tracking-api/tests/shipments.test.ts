import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { insertShipment, resetDatabase, validShipmentPayload } from './helpers';

const app = createApp();

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe('POST /v1/shipments', () => {
  it('creates a shipment with defaults applied', async () => {
    const res = await request(app).post('/v1/shipments').send(validShipmentPayload());

    expect(res.status).toBe(201);
    expect(res.body.trackingCode).toMatch(/^NL\d{10}$/);
    expect(res.body.serviceLevel).toBe('STANDARD');
    expect(res.body.signatureRequired).toBe(false);
    expect(res.body.status).toBe('CREATED');
  });

  it('rejects a non-positive weight', async () => {
    const res = await request(app)
      .post('/v1/shipments')
      .send(validShipmentPayload({ weightGrams: -5 }));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details[0].path).toBe('weightGrams');
  });

  it('rejects identical origin and destination hubs', async () => {
    const res = await request(app)
      .post('/v1/shipments')
      .send(validShipmentPayload({ destinationHub: 'DEL-01' }));

    expect(res.status).toBe(400);
  });

  it('rejects malformed JSON', async () => {
    const res = await request(app)
      .post('/v1/shipments')
      .set('content-type', 'application/json')
      .send('{"customerRef":');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });
});

describe('POST /v1/shipments/import', () => {
  it('imports a batch of shipments', async () => {
    const res = await request(app)
      .post('/v1/shipments/import')
      .send({ shipments: [validShipmentPayload(), validShipmentPayload(), validShipmentPayload()] });

    expect(res.status).toBe(201);
    expect(res.body.imported).toBe(3);

    const summary = await request(app).get('/v1/shipments/summary');
    expect(summary.body.total).toBe(3);
  });
});

describe('GET /v1/shipments', () => {
  it('returns newest shipments first and pages with a cursor', async () => {
    const oldest = await insertShipment({ createdAt: new Date('2026-01-01T10:00:00.000Z') });
    const middle = await insertShipment({ createdAt: new Date('2026-01-02T10:00:00.000Z') });
    const newest = await insertShipment({ createdAt: new Date('2026-01-03T10:00:00.000Z') });

    const first = await request(app).get('/v1/shipments?limit=2');
    expect(first.status).toBe(200);
    expect(first.body.data.map((s: { trackingCode: string }) => s.trackingCode)).toEqual([
      newest.trackingCode,
      middle.trackingCode,
    ]);
    expect(first.body.page.hasMore).toBe(true);

    const second = await request(app).get(`/v1/shipments?limit=2&cursor=${first.body.page.nextCursor}`);
    expect(second.body.data.map((s: { trackingCode: string }) => s.trackingCode)).toEqual([
      oldest.trackingCode,
    ]);
    expect(second.body.page).toEqual({ hasMore: false, nextCursor: null });
  });

  it('filters by status', async () => {
    await insertShipment({ status: 'IN_TRANSIT' });
    await insertShipment({ status: 'CREATED' });

    const res = await request(app).get('/v1/shipments?status=IN_TRANSIT');
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].status).toBe('IN_TRANSIT');
  });

  it('rejects limits above 100', async () => {
    const res = await request(app).get('/v1/shipments?limit=500');
    expect(res.status).toBe(400);
  });

  it('rejects a malformed cursor', async () => {
    const res = await request(app).get('/v1/shipments?cursor=not-a-cursor');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_CURSOR');
  });
});

describe('GET /v1/shipments/:trackingCode', () => {
  it('returns the shipment with its scans in chronological order', async () => {
    const shipment = await insertShipment();
    await prisma.scanEvent.createMany({
      data: [
        { shipmentId: shipment.id, type: 'ARRIVED_HUB', hubCode: 'BLR-01', scannedAt: new Date('2026-01-02T00:00:00Z') },
        { shipmentId: shipment.id, type: 'PICKED_UP', hubCode: 'DEL-01', scannedAt: new Date('2026-01-01T00:00:00Z') },
      ],
    });

    const res = await request(app).get(`/v1/shipments/${shipment.trackingCode}`);
    expect(res.status).toBe(200);
    expect(res.body.scans.map((s: { type: string }) => s.type)).toEqual(['PICKED_UP', 'ARRIVED_HUB']);
  });

  it('returns 404 for an unknown tracking code', async () => {
    const res = await request(app).get('/v1/shipments/NL0000000001');
    expect(res.status).toBe(404);
  });

  it('returns 400 for a malformed tracking code', async () => {
    const res = await request(app).get('/v1/shipments/abc');
    expect(res.status).toBe(400);
  });
});

describe('PATCH /v1/shipments/:trackingCode', () => {
  it('updates the destination hub', async () => {
    const shipment = await insertShipment();

    const res = await request(app)
      .patch(`/v1/shipments/${shipment.trackingCode}`)
      .send({ destinationHub: 'HYD-01' });

    expect(res.status).toBe(200);
    expect(res.body.destinationHub).toBe('HYD-01');
    expect(res.body.customerRef).toBe(shipment.customerRef);
  });

  it('rejects a destination equal to the origin', async () => {
    const shipment = await insertShipment({ originHub: 'DEL-01' });

    const res = await request(app)
      .patch(`/v1/shipments/${shipment.trackingCode}`)
      .send({ destinationHub: 'DEL-01' });

    expect(res.status).toBe(422);
  });

  it('returns 404 for an unknown shipment', async () => {
    const res = await request(app).patch('/v1/shipments/NL0000000001').send({ destinationHub: 'HYD-01' });
    expect(res.status).toBe(404);
  });
});
