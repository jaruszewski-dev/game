import { inspect } from 'node:util';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import {
  authRequest,
  BASE_URL,
  newEmail,
  openTestDb,
  PASSWORD,
  SECRET,
  sessionCookieOf,
  setAuthEnv,
} from '../../test/auth';
import { GET } from '../app/api/farm/route';
import { createAuth } from './auth';

const db = openTestDb();
const UNREACHABLE = 'postgres://osada:tajne-haslo-bazy@127.0.0.1:1/osada';

// Osobny plik, bo połączenie z bazą powstaje raz na moduł.
beforeAll(() => {
  setAuthEnv();
  process.env.DATABASE_URL = UNREACHABLE;
});
afterAll(async () => {
  await db.$client.end();
});

it('błąd bazy przy odczycie sesji daje 500, a log nie zawiera tokenu ani zapytania', async () => {
  const auth = createAuth({
    db,
    secret: SECRET,
    baseURL: BASE_URL,
    rateLimit: { max: 1000, window: 60 },
  });
  const cookie = sessionCookieOf(
    await auth.handler(
      authRequest('sign-up/email', { name: '', email: newEmail(), password: PASSWORD }),
    ),
  );
  const token = decodeURIComponent(cookie).split('=')[1]?.split('.')[0] ?? '';
  expect(token).not.toBe('');
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});

  const response = await GET(new Request(`${BASE_URL}/api/farm`, { headers: { cookie } }));

  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ code: 'INTERNAL_ERROR' });
  expect(response.headers.get('cache-control')).toBe('no-store');
  const output = inspect(log.mock.calls, { depth: 10 });
  expect(output).toContain('ECONNREFUSED');
  for (const secret of [token, 'params', 'select', 'tajne-haslo-bazy']) {
    expect(output).not.toContain(secret);
  }
});
