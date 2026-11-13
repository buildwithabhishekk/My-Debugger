import { z } from 'zod';
import { AppError } from './errors';

export interface ShipmentCursor {
  createdAt: Date;
  id: string;
}

const payloadSchema = z.object({
  c: z.iso.datetime(),
  i: z.uuid(),
});

export function encodeCursor(cursor: ShipmentCursor): string {
  const payload = { c: cursor.createdAt.toISOString(), i: cursor.id };
  return Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
}

export function decodeCursor(raw: string): ShipmentCursor {
  try {
    const json = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'));
    const payload = payloadSchema.parse(json);
    return { createdAt: new Date(payload.c), id: payload.i };
  } catch {
    throw new AppError(400, 'INVALID_CURSOR', 'The supplied cursor is not valid');
  }
}
