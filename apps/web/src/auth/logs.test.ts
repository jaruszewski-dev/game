import { inspect } from 'node:util';
import { createDb } from '@osada/db';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  authRequest,
  BASE_URL,
  newEmail,
  openTestDb,
  PASSWORD,
  SECRET,
  sessionCookieOf,
} from '../../test/auth';
import { createAuth } from './auth';
import { ConfigError, logSafely, toSafeError } from './safe-error';

const db = openTestDb();
const createTestAuth = (database = db) =>
  createAuth({
    db: database,
    secret: SECRET,
    baseURL: BASE_URL,
    rateLimit: { max: 1000, window: 60 },
  });
const auth = createTestAuth();

let logs: string[] = [];
beforeEach(() => {
  logs = [];
  for (const level of ['debug', 'info', 'log', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => {
      logs.push(args.map((arg) => inspect(arg, { depth: 10 })).join(' '));
    });
  }
});
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await db.$client.end();
});

const signUp = (email: string, name = '', target = auth) =>
  target.handler(authRequest('sign-up/email', { name, email, password: PASSWORD }));

/** Żaden log nie zawiera adresu, parametrów zapytania ani podanych sekretów. */
function expectCleanLogs(...secrets: string[]) {
  const output = logs.join('\n');
  for (const secret of ['@example.com', 'params', PASSWORD, ...secrets]) {
    expect(output).not.toContain(secret);
  }
  return output;
}

describe('logi po błędach bazy', () => {
  it('równoczesne rejestracje: czysty log z kodem i więzami, a gracz widzi zajęty adres', async () => {
    const email = newEmail();

    const responses = await Promise.all([signUp(email), signUp(email), signUp(email)]);

    const rejected = responses.filter(({ status }) => status !== 200);
    expect(rejected).toHaveLength(2);
    for (const response of rejected) {
      expect(response.status).toBe(422);
      expect((await response.json()).code).toMatch(/^USER_ALREADY_EXISTS/);
    }
    const output = expectCleanLogs(email);
    expect(output).toContain('code=23505');
    expect(output).toContain('constraint=user_email_unique');
  });

  it('znak NUL w nazwie nie ujawnia adresu', async () => {
    const response = await signUp(newEmail(), 'a\u0000b');

    expect(response.status).toBe(422);
    expect((await response.json()).code).toBe('FAILED_TO_CREATE_USER');
    expect(expectCleanLogs()).toContain('code=22021');
  });

  it('błąd zapisu hasła i sesji nie ujawnia skrótu ani tokenu', async () => {
    const email = newEmail();
    for (const table of ['account', 'session']) {
      // Osobne połączenie z innym search_path: tabela bez kolumn psuje tylko te zapytania.
      const schema = `broken_${table}`;
      await db.execute(
        sql.raw(`create schema "${schema}"; create table "${schema}"."${table}" ()`),
      );
      const url = new URL(String(db.$client.options.connectionString));
      url.searchParams.set('options', `-c search_path=${schema},public`);
      const broken = createDb(url.href);
      logs = [];

      const response = await signUp(email, '', createTestAuth(broken));

      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ code: 'INTERNAL_ERROR' });
      expect(expectCleanLogs('insert into')).toContain('code=42703');
      await broken.$client.end();
    }
  });

  it('błąd odczytu sesji nie ujawnia tokenu', async () => {
    const cookie = sessionCookieOf(await signUp(newEmail()));
    const token = decodeURIComponent(cookie).split('=')[1]?.split('.')[0] ?? '';
    expect(token).not.toBe('');
    const unreachable = createDb('postgres://osada:tajne-haslo-bazy@127.0.0.1:1/osada');

    const error = await createTestAuth(unreachable)
      .api.getSession({ headers: new Headers({ cookie }) })
      .catch((reason: unknown) => reason);

    expect(error).toBeInstanceOf(Error);
    logs.push(inspect(toSafeError(error), { depth: 10 }));
    expect(expectCleanLogs(token, 'tajne-haslo-bazy')).toContain('ECONNREFUSED');
    await unreachable.$client.end();
  });
});

describe('toSafeError', () => {
  it('pomija treść, detail i parametry, także w przyczynie i stosie', () => {
    const cause = Object.assign(new Error('Key (email)=(a@example.com)'), {
      code: '23505',
      detail: 'Key (email)=(a@example.com) already exists.',
    });
    const error = Object.assign(
      new Error('Failed query\nparams: a@example.com\n    at x', { cause }),
      {
        params: ['a@example.com'],
      },
    );

    const output = inspect(toSafeError(error), { depth: 10 });

    expect(output).not.toMatch(/example|params|at x/);
    expect(output).toContain('code=23505');
    expect(output).toContain('logs.test.ts');
  });

  it('nie zmienia błędu konfiguracji', () => {
    const error = new ConfigError('Brak DATABASE_URL');
    expect(toSafeError(error)).toBe(error);
  });
});

it('logSafely oczyszcza treść błędu podaną jako napis i pomija obiekty', () => {
  logSafely('error', 'Failed query: select 1\nparams: a@example.com', { token: 'tajny' });
  logSafely('warn', 'Konto a@example.com');
  expect(expectCleanLogs('tajny', 'a@')).toContain('Failed query');
});
