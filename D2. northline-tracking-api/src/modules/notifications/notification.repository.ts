import { prisma } from '../../lib/prisma';

export const notificationRepository = {
  async claimPending(limit: number) {
    const claimed = await prisma.$queryRaw<{ id: string }[]>`
      UPDATE "NotificationJob"
      SET "status" = 'SENDING',
          "attempts" = "attempts" + 1,
          "updatedAt" = (NOW() AT TIME ZONE 'UTC')
      WHERE "id" IN (
        SELECT "id"
        FROM "NotificationJob"
        WHERE "status" = 'PENDING'
        ORDER BY "createdAt" ASC
        LIMIT ${limit}
        FOR UPDATE SKIP LOCKED
      )
      RETURNING "id"
    `;

    if (claimed.length === 0) return [];

    return prisma.notificationJob.findMany({
      where: { id: { in: claimed.map((row) => row.id) } },
      include: { shipment: { select: { trackingCode: true } } },
      orderBy: { createdAt: 'asc' },
    });
  },

  markSent(id: string) {
    return prisma.notificationJob.update({
      where: { id },
      data: { status: 'SENT', processedAt: new Date(), lastError: null },
    });
  },

  markAttemptFailed(id: string, message: string, exhausted: boolean) {
    return prisma.notificationJob.update({
      where: { id },
      data: {
        status: exhausted ? 'FAILED' : 'PENDING',
        lastError: message.slice(0, 500),
        processedAt: exhausted ? new Date() : null,
      },
    });
  },
};
