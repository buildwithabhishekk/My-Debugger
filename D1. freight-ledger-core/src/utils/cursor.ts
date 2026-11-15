import { PayloadValidationError } from '../errors/domain-errors.js';

export interface LedgerFeedCursor {
  berthArrivalAt: string;
  id: string;
}

export function encodeLedgerCursor(cursor: LedgerFeedCursor): string {
  const payload = JSON.stringify({
    berthArrivalAt: cursor.berthArrivalAt,
    id: cursor.id
  });
  return Buffer.from(payload, 'utf8').toString('base64url');
}

export function decodeLedgerCursor(encoded: string): LedgerFeedCursor {
  try {
    const raw = Buffer.from(encoded, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw) as Partial<LedgerFeedCursor>;

    if (
      !parsed ||
      typeof parsed.berthArrivalAt !== 'string' ||
      typeof parsed.id !== 'string' ||
      Number.isNaN(Date.parse(parsed.berthArrivalAt))
    ) {
      throw new Error('Malformed cursor structure');
    }

    return {
      berthArrivalAt: parsed.berthArrivalAt,
      id: parsed.id
    };
  } catch {
    throw new PayloadValidationError('Invalid pagination cursor token', {
      cursor: encoded
    });
  }
}
