import { randomUUID } from 'node:crypto';
import { user } from '@osada/db';
import { eq } from 'drizzle-orm';
import { getAuth } from '../src/auth/server';
import {
  authRequest,
  BASE_URL,
  newEmail,
  type openTestDb,
  PASSWORD,
  SESSION_COOKIE,
  sessionCookieOf,
} from './auth';

type TestDb = ReturnType<typeof openTestDb>;

/** Zakłada konto bez postaci. Dodatkowe pola trafiają do treści rejestracji. */
export async function registerAccount(db: TestDb, extra: Record<string, unknown> = {}) {
  const email = newEmail();
  const response = await getAuth().handler(
    authRequest('sign-up/email', { ...extra, name: '', email, password: PASSWORD }),
  );
  const cookie = sessionCookieOf(response);
  const [row] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (!row) throw new Error('Rejestracja nie założyła konta');
  return { id: row.id, email, cookie };
}

/** Wygląd wprost z kolumny, z pominięciem funkcji gry. */
export async function storedAppearance(db: TestDb, userId: string): Promise<unknown> {
  const [row] = await db
    .select({ appearance: user.appearance })
    .from(user)
    .where(eq(user.id, userId));
  if (!row) throw new Error('Brak konta');
  return row.appearance;
}

export const invalidSessions = [
  { name: 'bez ciasteczka', cookie: '' },
  { name: 'ze zmyśloną sesją', cookie: `${SESSION_COOKIE}=${randomUUID()}.podpis` },
];

/** `body` jako napis idzie bez zmian, reszta jako JSON. */
export function characterRequest(cookie: string, body: unknown): Request {
  return new Request(`${BASE_URL}/api/character`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: BASE_URL, cookie },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}
