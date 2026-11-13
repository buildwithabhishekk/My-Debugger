import { logger } from '../../lib/logger';
import type { EmailGateway } from './email-gateway';
import { notificationRepository } from './notification.repository';

type ClaimedJob = Awaited<ReturnType<typeof notificationRepository.claimPending>>[number];

export interface NotificationWorkerOptions {
  pollMs: number;
  batchSize: number;
  maxAttempts: number;
}

const TEMPLATE_BY_KIND = {
  DELIVERED: 'shipment-delivered',
  DELIVERY_FAILED: 'delivery-failed',
} as const;

export class NotificationWorker {
  private timer: NodeJS.Timeout | null = null;
  private stopping = false;

  constructor(
    private readonly gateway: EmailGateway,
    private readonly options: NotificationWorkerOptions,
  ) {}

  start(): void {
    if (this.timer) return;
    this.stopping = false;
    this.timer = setInterval(() => {
      void this.tick();
    }, this.options.pollMs);
    logger.info('notification worker started', {
      pollMs: this.options.pollMs,
      batchSize: this.options.batchSize,
    });
  }

  async stop(): Promise<void> {
    this.stopping = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    logger.info('notification worker stopped');
  }

  async tick(): Promise<number> {
    if (this.stopping) return 0;
    try {
      const jobs = await notificationRepository.claimPending(this.options.batchSize);
      await Promise.all(jobs.map((job) => this.dispatch(job)));
      return jobs.length;
    } catch (err) {
      logger.error('notification poll failed', { err });
      return 0;
    }
  }

  private async dispatch(job: ClaimedJob): Promise<void> {
    logger.info('notification dispatch started', {
      jobId: job.id,
      trackingCode: job.shipment.trackingCode,
      attempt: job.attempts,
    });

    try {
      await this.gateway.send({
        to: job.recipientEmail,
        template: TEMPLATE_BY_KIND[job.kind],
        trackingCode: job.shipment.trackingCode,
      });
      await notificationRepository.markSent(job.id);
      logger.info('notification dispatched', { jobId: job.id });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const exhausted = job.attempts >= this.options.maxAttempts;
      await notificationRepository.markAttemptFailed(job.id, message, exhausted);
      logger.warn('notification dispatch failed', { jobId: job.id, attempt: job.attempts, exhausted });
    }
  }
}
