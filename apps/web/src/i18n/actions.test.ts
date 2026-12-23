import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  authRequest,
  newEmail,
  openTestDb,
  PASSWORD,
  sessionCookieOf,
  setAuthEnv,
} from '../../test/auth';
import { setRequestHeaders, writtenCookies } from '../../test/next-headers';
import { POST } from '../app/api/auth/[...all]/route';
import { setLocale } from './actions';

vi.mock('next/headers', () => import('../../test/next-headers'));

const db = openTestDb();

beforeAll(setAuthEnv);
afterAll(async () => {
  await db.$client.end();
});

async function register() {
  const email = newEmail();
  const response = await POST(
    authRequest('sign-up/email', { name: '', email, password: PASSWORD }, { cookie: 'locale=en' }),
  );
  return { email, cookie: sessionCookieOf(response) };
}

const localeOf = async (email: string) =>
  (await db.query.user.findFirst({ where: (table, { eq }) => eq(table.email, email) }))?.locale;

function switchTo(locale: string) {
  const formData = new FormData();
  formData.set('locale', locale);
  return setLocale(formData);
}

describe('setLocale', () => {
  it('zalogowanemu zmienia ciasteczko i język konta, innym kontom nie', async () => {
    const player = await register();
    const other = await register();
    setRequestHeaders({ cookie: player.cookie });

    await switchTo('pl');

    expect(writtenCookies()).toEqual([{ name: 'locale', value: 'pl' }]);
    expect(await localeOf(player.email)).toBe('pl');
    expect(await localeOf(other.email)).toBe('en');
  });

  it('niezalogowanemu zmienia samo ciasteczko', async () => {
    setRequestHeaders();

    await switchTo('pl');

    expect(writtenCookies()).toEqual([{ name: 'locale', value: 'pl' }]);
  });

  it('niepoprawny język niczego nie zmienia', async () => {
    const { email, cookie } = await register();
    setRequestHeaders({ cookie });

    await switchTo('de');

    expect(writtenCookies()).toEqual([]);
    expect(await localeOf(email)).toBe('en');
  });
});
