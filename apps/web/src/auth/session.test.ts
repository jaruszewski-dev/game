import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  authRequest,
  BASE_URL,
  newEmail,
  PASSWORD,
  SESSION_COOKIE,
  sessionCookieOf,
  setAuthEnv,
} from '../../test/auth';
import { setRequestHeaders } from '../../test/next-headers';
import { POST } from '../app/api/auth/[...all]/route';
import { withSession } from './api';
import { getSession, requireSession } from './server';

vi.mock('next/headers', () => import('../../test/next-headers'));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));

beforeAll(setAuthEnv);
beforeEach(() => setRequestHeaders());

async function register() {
  const email = newEmail();
  const response = await POST(
    authRequest('sign-up/email', { name: '', email, password: PASSWORD }),
  );
  return { email, cookie: sessionCookieOf(response) };
}

async function revokedCookie() {
  const { cookie } = await register();
  await POST(authRequest('sign-out', {}, { cookie }));
  return cookie;
}

const invalidCookies = [
  { name: 'bez ciasteczka', cookie: async () => '' },
  { name: 'ze zmyśloną sesją', cookie: async () => `${SESSION_COOKIE}=zmyslona.podpis` },
  { name: 'z sesją po wylogowaniu', cookie: revokedCookie },
];

describe('strony gry', () => {
  it.each(invalidCookies)('$name przekierowuje do logowania', async ({ cookie }) => {
    setRequestHeaders({ cookie: await cookie() });

    expect(await getSession()).toBeNull();
    await expect(requireSession()).rejects.toThrow(/^REDIRECT \/login$/);
  });

  it('z sesją zwraca zalogowanego użytkownika', async () => {
    const { email, cookie } = await register();
    setRequestHeaders({ cookie });

    expect((await getSession())?.user.email).toBe(email);
    expect((await requireSession()).user.email).toBe(email);
  });
});

describe('withSession', () => {
  /** Nagłówki trafiają też do `next/headers`, tak jak w prawdziwym żądaniu. */
  function gameRequest(cookie: string) {
    setRequestHeaders({ cookie });
    return new Request(`${BASE_URL}/api/commands`, { method: 'POST', headers: { cookie } });
  }

  it.each(invalidCookies)('$name daje 401 z kodem', async ({ cookie }) => {
    const handler = vi.fn(async () => Response.json({ ok: true }));

    const response = await withSession(handler)(gameRequest(await cookie()));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'UNAUTHORIZED' });
    expect(handler).not.toHaveBeenCalled();
  });

  it('z sesją przekazuje żądanie i sesję dalej', async () => {
    const { email, cookie } = await register();
    const request = gameRequest(cookie);

    const response = await withSession(async (received, session) =>
      Response.json({ sameRequest: received === request, email: session.user.email }),
    )(request);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ sameRequest: true, email });
  });
});
