export class DomainError extends Error {
  public readonly statusCode: number;
  public readonly errorCode: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    message: string,
    statusCode: number,
    errorCode: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.errorCode = errorCode;
    this.details = details;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ResourceNotFoundError extends DomainError {
  constructor(resource: string, identifier: string) {
    super(`${resource} '${identifier}' was not found`, 404, 'RESOURCE_NOT_FOUND', {
      resource,
      identifier
    });
  }
}

export class LedgerStateConflictError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 409, 'LEDGER_STATE_CONFLICT', details);
  }
}

export class CreditCeilingExceededError extends DomainError {
  constructor(scacCode: string, attemptedTotalCents: number, creditLimitCents: number) {
    super(
      `Settlement payout exceeds active credit ceiling for carrier ${scacCode}`,
      422,
      'CREDIT_CEILING_EXCEEDED',
      {
        scacCode,
        attemptedTotalCents,
        creditLimitCents
      }
    );
  }
}

export class PayloadValidationError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super(message, 400, 'PAYLOAD_VALIDATION_ERROR', details);
  }
}
