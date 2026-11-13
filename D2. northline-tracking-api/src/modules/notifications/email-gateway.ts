import { setTimeout as sleep } from 'node:timers/promises';
import { logger } from '../../lib/logger';

export interface OutboundEmail {
  to: string;
  template: 'shipment-delivered' | 'delivery-failed';
  trackingCode: string;
}

export interface EmailGateway {
  send(message: OutboundEmail): Promise<void>;
}

export class SimulatedEmailGateway implements EmailGateway {
  constructor(private readonly latencyMs: number) {}

  async send(message: OutboundEmail): Promise<void> {
    await sleep(this.latencyMs);
    logger.info('email gateway accepted message', {
      to: message.to,
      template: message.template,
      trackingCode: message.trackingCode,
    });
  }
}
