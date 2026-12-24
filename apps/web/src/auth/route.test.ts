import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  authRequest,
  newEmail,
  openTestDb,
  PASSWORD,
  sessionCookieOf,
  setAuthEnv,
} from '../../test/auth';
import { POST } from '../app/api/auth/[...all]/route';

const db = openTestDb();

beforeAll(setAuthEnv);
afterAll(async () => {
  await db.$client.end();
});

const signUp = (email: string) =>
  POST(authRequest('sign-up/email', { name: '', email, password: PASSWORD }));

describe('/api/auth', () => {
  it('obsługuje rejestrację, wylogowanie i logowanie', async () => {
    const email = newEmail();

    const registered = await signUp(email);
    expect(registered.status).toBe(200);

    const cookie = sessionCookieOf(registered);
    expect((await POST(authRequest('sign-out', {}, { cookie }))).status).toBe(200);

    const loggedIn = await POST(authRequest('sign-in/email', { email, password: PASSWORD }));
    expect(loggedIn.status).toBe(200);
    expect(sessionCookieOf(loggedIn)).not.toBe(cookie);
  });

  it('update-user daje 404 i nie zmienia konta', async () => {
    const email = newEmail();
    const cookie = sessionCookieOf(await signUp(email));
    const readUser = () =>
      db.query.user.findFirst({ where: (table, { eq }) => eq(table.email, email) });
    const before = await readUser();

    const response = await POST(
      authRequest('update-user', { name: 'Zmieniona', locale: 'pl' }, { cookie }),
    );

    expect(response.status).toBe(404);
    expect(before).toBeDefined();
    expect(await readUser()).toEqual(before);
  });

  it.each([
    'change-email',
    'change-password',
    'delete-user',
    'get-session',
    'request-password-reset',
    'revoke-sessions',
    'send-verification-email',
    'sign-in/social',
    'sign-in/email/extra',
    'sign-in',
    'nieznane',
  ])('%s daje 404 także z sesją', async (path) => {
    const cookie = sessionCookieOf(await signUp(newEmail()));

    expect((await POST(authRequest(path, {}, { cookie }))).status).toBe(404);
  });
});
