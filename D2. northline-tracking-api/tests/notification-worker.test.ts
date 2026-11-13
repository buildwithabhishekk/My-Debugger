import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { prisma } from '../src/lib/prisma';
import type { EmailGateway } from '../src/modules/notifications/email-gateway';
import { NotificationWorker } from '../src/modules/notifications/notification.worker';
import { insertShipment, resetDatabase } from './helpers';

beforeEach(resetDatabase);
afterAll(() => prisma.$disconnect());

const options = { pollMs: 50, batchSize: 10, maxAttempts: 2 };

async function queueJob() {
  const shipment = await insertShipment({ status: 'DELIVERED' });
  return prisma.notificationJob.create({
    data: { shipmentId: shipment.id, kind: 'DELIVERED', recipientEmail: shipment.recipientEmail },
  });
}

describe('NotificationWorker.tick', () => {
  it('sends pending notifications and marks them SENT', async () => {
    const job = await queueJob();
    const gateway: EmailGateway = { send: vi.fn().mockResolvedValue(undefined) };

    const processed = await new NotificationWorker(gateway, options).tick();

    expect(processed).toBe(1);
    expect(gateway.send).toHaveBeenCalledWith(
      expect.objectContaining({ template: 'shipment-delivered' }),
    );
    const refreshed = await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(refreshed).toMatchObject({ status: 'SENT', attempts: 1 });
    expect(refreshed.processedAt).not.toBeNull();
  });

  it('returns a failed job to PENDING until attempts are exhausted', async () => {
    const job = await queueJob();
    const gateway: EmailGateway = { send: vi.fn().mockRejectedValue(new Error('gateway unavailable')) };
    const worker = new NotificationWorker(gateway, options);

    await worker.tick();
    let refreshed = await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(refreshed).toMatchObject({ status: 'PENDING', attempts: 1, lastError: 'gateway unavailable' });

    await worker.tick();
    refreshed = await prisma.notificationJob.findUniqueOrThrow({ where: { id: job.id } });
    expect(refreshed).toMatchObject({ status: 'FAILED', attempts: 2 });
  });

  it('does nothing when no jobs are pending', async () => {
    const gateway: EmailGateway = { send: vi.fn() };
    expect(await new NotificationWorker(gateway, options).tick()).toBe(0);
    expect(gateway.send).not.toHaveBeenCalled();
  });
});
