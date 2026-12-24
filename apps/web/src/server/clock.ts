import { ApiError } from './api-error';

const OFFSET_HEADER = 'x-test-clock-offset-ms';

/**
 * Zegar serwera dla jednego żądania. Nagłówek przesuwa czas tylko przy DEV_PREVIEW=1, więc tej
 * flagi nie wolno ustawiać na publicznym serwerze. NODE_ENV nie wystarczy: e2e działa na wersji
 * produkcyjnej.
 */
export function requestClock(request: Request): () => number {
  const header = process.env.DEV_PREVIEW === '1' ? request.headers.get(OFFSET_HEADER) : null;
  if (header === null) return Date.now;

  const offset = Number(header);
  if (!/^\d+$/.test(header) || !Number.isSafeInteger(Date.now() + offset)) {
    throw new ApiError(400, 'INVALID_REQUEST');
  }
  return () => Date.now() + offset;
}
