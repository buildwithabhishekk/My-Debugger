import type { ErrorRequestHandler } from 'express';
import { ZodError } from 'zod';
import { Prisma } from '../generated/prisma/client';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';

interface HttpLikeError {
  status: number;
  type?: string;
  message: string;
}

function isHttpLikeError(err: unknown): err is HttpLikeError {
  return (
    typeof err === 'object' &&
    err !== null &&
    typeof (err as { status?: unknown }).status === 'number' &&
    (err as { status: number }).status >= 400 &&
    (err as { status: number }).status < 500
  );
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }

  const requestId = res.locals.requestId as string | undefined;
  const send = (status: number, code: string, message: string, details?: unknown) => {
    res.status(status).json({ error: { code, message, details, requestId } });
  };

  if (err instanceof ZodError) {
    send(
      400,
      'VALIDATION_ERROR',
      'Request validation failed',
      err.issues.map((issue) => ({ path: issue.path.join('.'), message: issue.message })),
    );
    return;
  }

  if (err instanceof AppError) {
    send(err.status, err.code, err.message, err.details);
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      send(409, 'CONFLICT', 'A record with the same unique value already exists');
      return;
    }
    if (err.code === 'P2025') {
      send(404, 'NOT_FOUND', 'Record not found');
      return;
    }
  }

  if (isHttpLikeError(err)) {
    send(err.status, err.type === 'entity.parse.failed' ? 'INVALID_JSON' : 'BAD_REQUEST', err.message);
    return;
  }

  logger.error('unhandled error', { requestId, method: req.method, path: req.originalUrl, err });
  send(500, 'INTERNAL_ERROR', 'Something went wrong');
};
