import { Request, Response, NextFunction } from 'express';
import { DomainError } from '../errors/domain-errors.js';

export function notFoundMiddleware(req: Request, _res: Response, next: NextFunction): void {
  next(
    new DomainError(
      `Route ${req.method} ${req.originalUrl} does not exist`,
      404,
      'ROUTE_NOT_FOUND'
    )
  );
}

export function globalErrorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.requestId ?? 'unassigned';

  if (err instanceof DomainError) {
    res.status(err.statusCode).json({
      error: {
        code: err.errorCode,
        message: err.message,
        details: err.details ?? null,
        requestId
      }
    });
    return;
  }

  const unexpectedMessage =
    err instanceof Error ? err.message : 'An unexpected internal error occurred';

  if (process.env.NODE_ENV !== 'test') {
    console.error(
      JSON.stringify({
        level: 'error',
        requestId,
        msg: 'Unhandled request failure',
        error: unexpectedMessage
      })
    );
  }

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected error occurred while processing the freight ledger operation',
      details: null,
      requestId
    }
  });
}
