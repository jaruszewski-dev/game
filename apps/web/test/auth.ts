import { randomUUID } from 'node:crypto';
import { createDb } from '@osada/db';
import { testDatabaseUrl } from '@osada/db/testing';

export const BASE_URL = 'http://localhost:3000';
export const SECRET = 'test-only-placeholder-secret-0123456789';
/** Ziarno z testów `game-core`: ceny dla godzin od 500 000 są tam policzone niezależnie. */
export const MARKET_SEED = '000102030405060708090a0b0c0d0e0f';
export const PASSWORD = 'zimowa-osada-1';
export const SESSION_COOKIE = 'better-auth.session_token';

export const openTestDb = () => createDb(testDatabaseUrl('web_test'));

/** Środowisko dla `getAuth()`, które czyta je przy pierwszym użyciu. */
export function setAuthEnv(): void {
  Object.assign(process.env, {
    DATABASE_URL: testDatabaseUrl('web_test'),
    BETTER_AUTH_SECRET: SECRET,
    BETTER_AUTH_URL: BASE_URL,
    MARKET_SEED,
    AUTH_RATE_LIMIT_MAX: '1000',
    AUTH_RATE_LIMIT_WINDOW_SECONDS: '60',
  });
}

export const newEmail = () => `${randomUUID()}@example.com`;

let lastIp = 0;
/** Limiter liczy próby per IP we wspólnej pamięci, więc każdy test dostaje własny adres. */
export const newIp = () => {
  lastIp += 1;
  return `10.0.${Math.floor(lastIp / 256)}.${lastIp % 256}`;
};

/** Żądanie POST do API logowania, takie jak z formularza. */
export function authRequest(
  path: string,
  body: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Request {
  return new Request(`${BASE_URL}/api/auth/${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      origin: BASE_URL,
      'x-forwarded-for': newIp(),
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

/** Surowy nagłówek Set-Cookie o podanej nazwie. */
export const setCookieOf = (response: Response, name: string) =>
  response.headers.getSetCookie().find((cookie) => cookie.startsWith(`${name}=`));

/** Wartość nagłówka Cookie z sesją z odpowiedzi. */
export function sessionCookieOf(response: Response): string {
  const cookie = setCookieOf(response, SESSION_COOKIE)?.split(';')[0];
  if (!cookie) throw new Error(`Brak ciasteczka sesji, status ${response.status}`);
  return cookie;
}
