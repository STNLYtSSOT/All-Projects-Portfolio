/** Errors the API answers with on purpose. Anything else becomes a 500 with no detail. */
import type { ErrorCode } from '@vednan/shared';

export class AppError extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly status: number,
    message: string,
    readonly fields?: Record<string, string[]>,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new AppError('NOT_FOUND', 404, `${what} not found`);
export const invalidState = (message: string) => new AppError('INVALID_STATE', 409, message);
export const forbidden = (message = 'Your role cannot do this') => new AppError('FORBIDDEN', 403, message);
export const conflict = (message: string, fields?: Record<string, string[]>) => new AppError('CONFLICT', 409, message, fields);
