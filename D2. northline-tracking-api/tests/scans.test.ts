import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app';
import { prisma } from '../src/lib/prisma';
import { insertShipment, resetDatabase } from './helpers';

const app = createApp();

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

describe('POST /v1/shipments/:trackingCode/scans', () => {
  it('moves the shipment to IN_TRANSIT without queueing a notification', async () => {
    const shipment = await insertShipment();

    const res = await request(app)
      .post(`/v1/shipments/${shipment.trackingCode}/scans`)
      .send({ type: 'PICKED_UP', hubCode: 'DEL-01' });

    expect(res.status).toBe(201);
    const refreshed = await prisma.shipment.findUniqueOrThrow({ where: { id: shipment.id } });
    expect(refreshed.status).toBe('IN_TRANSIT');
    expect(await prisma.notificationJob.count()).toBe(0);
  });

  it('queues a notification when the shipment is delivered', async () => {
    const shipment = await insertShipment({ status: 'OUT_FOR_DELIVERY' });

    const res = await request(app)
      .post(`/v1/shipments/${shipment.trackingCode}/scans`)
      .send({ type: 'DELIVERED', hubCode: 'BLR-01' });

    expect(res.status).toBe(201);
    const refreshed = await prisma.shipment.findUniqueOrThrow({ where: { id: shipment.id } });
    expect(refreshed.status).toBe('DELIVERED');

    const jobs = await prisma.notificationJob.findMany();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ kind: 'DELIVERED', status: 'PENDING', attempts: 0 });
  });

  it('refuses scans for a delivered shipment', async () => {
    const shipment = await insertShipment({ status: 'DELIVERED' });

    const res = await request(app)
      .post(`/v1/shipments/${shipment.trackingCode}/scans`)
      .send({ type: 'ARRIVED_HUB', hubCode: 'BLR-01' });

    expect(res.status).toBe(409);
    expect(await prisma.scanEvent.count()).toBe(0);
  });

  it('returns 404 for an unknown shipment', async () => {
    const res = await request(app)
      .post('/v1/shipments/NL0000000001/scans')
      .send({ type: 'PICKED_UP', hubCode: 'DEL-01' });

    expect(res.status).toBe(404);
  });
});
