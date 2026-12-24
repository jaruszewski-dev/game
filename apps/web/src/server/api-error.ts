import type { ApiErrorCode } from '../game/farm-api';

/** Oczekiwany błąd żądania; `withSession` zamienia go na odpowiedź z kodem. */
export class ApiError extends Error {
  override name = 'ApiError';

  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
  ) {
    super(code);
  }
}
