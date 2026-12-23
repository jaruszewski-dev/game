import { setUserLocale } from '@osada/db';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import {
  authRequest,
  BASE_URL,
  newEmail,
  newIp,
  openTestDb,
  PASSWORD,
  SECRET,
  SESSION_COOKIE,
  sessionCookieOf,
  setCookieOf,
} from '../../test/auth';
import { createAuth } from './auth';

const DAY_MS = 24 * 60 * 60 * 1000;

const db = openTestDb();
const createTestAuth = (rateLimit = { max: 1000, window: 60 }) =>
  createAuth({ db, secret: SECRET, baseURL: BASE_URL, rateLimit });
const auth = createTestAuth();

afterEach(() => {
  vi.useRealTimers();
});

afterAll(async () => {
  await db.$client.end();
});

type HeaderMap = Record<string, string>;

const signUp = (email: string, headers?: HeaderMap, extra: Record<string, unknown> = {}) =>
  auth.handler(
    authRequest('sign-up/email', { name: '', email, password: PASSWORD, ...extra }, headers),
  );
const signIn = (email: string, password = PASSWORD, headers?: HeaderMap) =>
  auth.handler(authRequest('sign-in/email', { email, password }, headers));
const sessionFor = (cookie: string) =>
  auth.api.getSession({ headers: new Headers({ cookie, origin: BASE_URL }) });

const findUser = (email: string) =>
  db.query.user.findFirst({ where: (table, { eq }) => eq(table.email, email) });
const sessionsOf = (userId: string) =>
  db.query.session.findMany({ where: (table, { eq }) => eq(table.userId, userId) });

async function registeredUser(headers?: HeaderMap) {
  const email = newEmail();
  const response = await signUp(email, headers);
  expect(response.status).toBe(200);
  const row = await findUser(email);
  if (!row) throw new Error('Rejestracja nie zapisała użytkownika');
  return { ...row, cookie: sessionCookieOf(response) };
}

/** Przesuwa tylko zegar; baza i sieć dalej używają prawdziwych timerów. */
function advanceClock(ms: number) {
  const target = Date.now() + ms;
  if (!vi.isFakeTimers()) vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(target);
}

describe('rejestracja', () => {
  it('zakłada konto i od razu loguje, bez weryfikacji adresu', async () => {
    const { id, email, emailVerified, cookie } = await registeredUser();

    expect(emailVerified).toBe(false);
    expect(await sessionsOf(id)).toHaveLength(1);
    expect((await sessionFor(cookie))?.user).toMatchObject({ id, email });
  });

  it('ciasteczko sesji jest httpOnly i ważne 30 dni', async () => {
    const response = await signUp(newEmail());

    const attributes = setCookieOf(response, SESSION_COOKIE)?.toLowerCase().split('; ');
    expect(attributes).toEqual(
      expect.arrayContaining(['httponly', 'samesite=lax', 'path=/', `max-age=${30 * 24 * 3600}`]),
    );
  });

  it('nie zapisuje hasła jawnym tekstem', async () => {
    const { id } = await registeredUser();

    const accounts = await db.query.account.findMany({
      where: (table, { eq }) => eq(table.userId, id),
    });
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.password).toEqual(expect.any(String));
    expect(accounts[0]?.password).not.toContain(PASSWORD);
  });

  it.each([
    { name: 'ten sam zapis', variant: (email: string) => email },
    { name: 'inna wielkość liter', variant: (email: string) => email.toUpperCase() },
  ])('odrzuca zajęty adres: $name', async ({ variant }) => {
    const { id, email } = await registeredUser();

    const response = await signUp(variant(email));

    expect(response.status).toBe(422);
    expect((await response.json()).code).toMatch(/^USER_ALREADY_EXISTS/);
    expect(setCookieOf(response, SESSION_COOKIE)).toBeUndefined();
    expect(await sessionsOf(id)).toHaveLength(1);
  });

  it('z dwóch równoczesnych rejestracji tego samego adresu udaje się jedna', async () => {
    const email = newEmail();

    const responses = await Promise.all([signUp(email), signUp(email)]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 422]);
  });

  it.each([
    { length: 7, status: 400, code: 'PASSWORD_TOO_SHORT' },
    { length: 8, status: 200, code: undefined },
    { length: 128, status: 200, code: undefined },
    { length: 129, status: 400, code: 'PASSWORD_TOO_LONG' },
  ])('hasło o długości $length: status $status', async ({ length, status, code }) => {
    const email = newEmail();

    const response = await signUp(email, {}, { password: 'a'.repeat(length) });

    expect(response.status).toBe(status);
    expect((await response.json()).code).toBe(code);
    expect((await findUser(email)) !== undefined).toBe(status === 200);
  });

  it.each(['', 'gracz', 'gracz@', '@example.com'])('odrzuca adres "%s"', async (email) => {
    const response = await signUp(email);

    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('VALIDATION_ERROR');
  });
});

describe('logowanie i wylogowanie', () => {
  it('wylogowanie unieważnia sesję na serwerze, a nie tylko ciasteczko', async () => {
    const { id, cookie } = await registeredUser();

    const response = await auth.handler(authRequest('sign-out', {}, { cookie }));

    expect(response.status).toBe(200);
    expect(setCookieOf(response, SESSION_COOKIE)?.toLowerCase()).toContain('max-age=0');
    expect(await sessionsOf(id)).toEqual([]);
    expect(await sessionFor(cookie)).toBeNull();
  });

  it('wylogowanie nie kończy sesji na innym urządzeniu', async () => {
    const { email, cookie } = await registeredUser();
    const other = sessionCookieOf(await signIn(email));

    await auth.handler(authRequest('sign-out', {}, { cookie }));

    expect((await sessionFor(other))?.user.email).toBe(email);
  });

  it.each([
    { name: 'ten sam zapis', variant: (email: string) => email },
    { name: 'inna wielkość liter', variant: (email: string) => email.toUpperCase() },
  ])('po wylogowaniu można się zalogować: $name', async ({ variant }) => {
    const { id, email, cookie } = await registeredUser();
    await auth.handler(authRequest('sign-out', {}, { cookie }));

    const response = await signIn(variant(email));

    expect(response.status).toBe(200);
    expect((await sessionFor(sessionCookieOf(response)))?.user.id).toBe(id);
  });

  it('odpowiedź na złe hasło i nieznany adres jest identyczna', async () => {
    const { email } = await registeredUser();
    const describeResponse = async (response: Response) => ({
      status: response.status,
      headers: [...response.headers],
      body: await response.text(),
    });

    const wrongPassword = await describeResponse(await signIn(email, 'zupelnie-inne'));
    const unknownEmail = await describeResponse(await signIn(newEmail(), 'zupelnie-inne'));

    expect(wrongPassword).toEqual(unknownEmail);
    expect(wrongPassword.status).toBe(401);
    expect(JSON.parse(wrongPassword.body).code).toBe('INVALID_EMAIL_OR_PASSWORD');
    expect(wrongPassword.headers.map(([name]) => name)).not.toContain('set-cookie');
  });
});

describe('czas życia sesji', () => {
  it('odczyt sesji jej nie przedłuża', async () => {
    const { id, cookie } = await registeredUser();
    const [before] = await sessionsOf(id);

    advanceClock(29 * DAY_MS);

    expect(await sessionFor(cookie)).not.toBeNull();
    expect((await sessionsOf(id))[0]?.expiresAt).toEqual(before?.expiresAt);
  });

  it('po 30 dniach sesja wygasa', async () => {
    const { cookie } = await registeredUser();

    advanceClock(30 * DAY_MS + 1000);

    expect(await sessionFor(cookie)).toBeNull();
  });
});

describe('limit prób', () => {
  // Więcej prób i dłuższe okno niż we wbudowanych regułach biblioteki (3 na 10 s).
  const MAX = 5;
  const WINDOW = 60;

  const endpoints = [
    { path: 'sign-in/email', body: () => ({ email: newEmail(), password: PASSWORD }), status: 401 },
    {
      path: 'sign-up/email',
      body: () => ({ name: '', email: newEmail(), password: PASSWORD }),
      status: 200,
    },
  ];

  it.each(endpoints)('$path: blokuje po limicie, do końca okna', async ({ path, body, status }) => {
    const limited = createTestAuth({ max: MAX, window: WINDOW });
    const ip = newIp();
    const attempt = async (from = ip) =>
      (await limited.handler(authRequest(path, body(), { 'x-forwarded-for': from }))).status;

    for (let i = 0; i < MAX; i += 1) expect(await attempt()).toBe(status);
    expect(await attempt()).toBe(429);
    expect(await attempt(newIp())).toBe(status);

    advanceClock((WINDOW - 10) * 1000);
    expect(await attempt()).toBe(429);

    advanceClock(11 * 1000);
    expect(await attempt()).toBe(status);
  });

  it('po limicie nie działa nawet poprawne hasło', async () => {
    const { email } = await registeredUser();
    const limited = createTestAuth({ max: 1, window: WINDOW });
    const headers = { 'x-forwarded-for': newIp() };
    await limited.handler(authRequest('sign-in/email', { email, password: 'zle-haslo' }, headers));

    const response = await limited.handler(
      authRequest('sign-in/email', { email, password: PASSWORD }, headers),
    );

    expect(response.status).toBe(429);
    expect(setCookieOf(response, SESSION_COOKIE)).toBeUndefined();
  });
});

describe('język konta', () => {
  it.each([
    { name: 'z ciasteczka', headers: { cookie: 'locale=pl' }, expected: 'pl' },
    { name: 'z przeglądarki', headers: { 'accept-language': 'pl-PL,pl;q=0.9' }, expected: 'pl' },
    {
      name: 'ciasteczko wygrywa z przeglądarką',
      headers: { cookie: 'locale=en', 'accept-language': 'pl' },
      expected: 'en',
    },
    {
      name: 'niepoprawne ciasteczko ustępuje przeglądarce',
      headers: { cookie: 'locale=de', 'accept-language': 'pl' },
      expected: 'pl',
    },
    { name: 'domyślny', headers: {}, expected: 'en' },
  ])('nowe konto dostaje bieżący język: $name', async ({ headers, expected }) => {
    expect((await registeredUser(headers as HeaderMap)).locale).toBe(expected);
  });

  it('pole locale z treści żądania nie działa', async () => {
    const email = newEmail();

    await signUp(email, { cookie: 'locale=en' }, { locale: 'pl' });

    // Dopuszczalne jest i odrzucenie żądania, i pominięcie pola.
    expect((await findUser(email))?.locale ?? 'en').toBe('en');
  });

  it('logowanie przywraca język konta w ciasteczku', async () => {
    const { id, email } = await registeredUser({ cookie: 'locale=en' });
    await setUserLocale(db, id, 'pl');

    const response = await signIn(email, PASSWORD, { cookie: 'locale=en' });

    const attributes = setCookieOf(response, 'locale')?.toLowerCase().split('; ');
    expect(attributes).toEqual(
      expect.arrayContaining([
        'locale=pl',
        'path=/',
        'httponly',
        'samesite=lax',
        `max-age=${365 * 24 * 3600}`,
      ]),
    );
  });

  it('nieudane logowanie nie zmienia języka', async () => {
    const { email } = await registeredUser({ cookie: 'locale=pl' });

    const response = await signIn(email, 'zle-haslo', { cookie: 'locale=en' });

    expect(setCookieOf(response, 'locale')).toBeUndefined();
  });

  it('sesja zawiera język konta', async () => {
    const { cookie } = await registeredUser({ cookie: 'locale=pl' });

    expect((await sessionFor(cookie))?.user.locale).toBe('pl');
  });
});
