import { user } from '@osada/db';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { openTestDb, setAuthEnv } from '../../../test/auth';
import { setRequestHeaders } from '../../../test/next-headers';
import { invalidSessions, registerAccount } from '../../../test/player';
import CharacterPage from '../../app/character/page';
import GamePage from '../../app/game/page';
import { findAppearance, requirePlayer } from './player';

vi.mock('next/headers', () => import('../../../test/next-headers'));
vi.mock('next/navigation', () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT ${url}`);
  },
}));
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));

const db = openTestDb();

beforeAll(setAuthEnv);
beforeEach(() => setRequestHeaders());
afterAll(async () => {
  await db.$client.end();
});

const bob = { gender: 'female', hairstyle: 'bob', hairColor: '#a1b2c3' };

/** Loguje nowe konto z podaną zawartością kolumny; `undefined` to konto bez postaci. */
async function logIn(appearance?: unknown) {
  const account = await registerAccount(db);
  if (appearance !== undefined) {
    await db.update(user).set({ appearance }).where(eq(user.id, account.id));
  }
  setRequestHeaders({ cookie: account.cookie });
  return account;
}

/** Cel przekierowania albo `rendered`. Inne błędy przechodzą dalej. */
async function visit(page: () => Promise<unknown>): Promise<string> {
  try {
    await page();
    return 'rendered';
  } catch (error) {
    const target = error instanceof Error && /^REDIRECT (.+)$/.exec(error.message)?.[1];
    if (target) return target;
    throw error;
  }
}

const pages = [
  {
    path: '/game',
    page: () => GamePage(),
    withoutCharacter: '/character',
    withCharacter: 'rendered',
  },
  {
    path: '/character',
    page: () => CharacterPage(),
    withoutCharacter: 'rendered',
    withCharacter: '/game',
  },
];

describe.each(pages)('strona $path', ({ page, withoutCharacter, withCharacter }) => {
  it.each(invalidSessions)('$name prowadzi do logowania', async ({ cookie }) => {
    setRequestHeaders({ cookie });
    expect(await visit(page)).toBe('/login');
  });

  it(`bez postaci: ${withoutCharacter}`, async () => {
    await logIn();
    expect(await visit(page)).toBe(withoutCharacter);
  });

  it(`z postacią: ${withCharacter}`, async () => {
    await logIn(bob);
    expect(await visit(page)).toBe(withCharacter);
  });

  it('z uszkodzonym wyglądem zgłasza błąd zamiast przekierowania', async () => {
    await logIn({ ...bob, hairstyle: 'curly' });
    await expect(visit(page)).rejects.toThrow();
  });
});

describe('requirePlayer', () => {
  it('zwraca sesję i wygląd', async () => {
    const { email } = await logIn(bob);

    const player = await requirePlayer();

    expect(player.session.user.email).toBe(email);
    expect(player.appearance).toEqual(bob);
  });
});

describe('findAppearance', () => {
  it('bez postaci zwraca null, z postacią jej wygląd', async () => {
    expect(await findAppearance((await logIn()).id)).toBeNull();
    expect(await findAppearance((await logIn(bob)).id)).toEqual(bob);
  });

  it.each([
    ['pusty obiekt', {}],
    ['fryzura drugiej płci', { ...bob, hairstyle: 'curly' }],
    ['napis', 'bob'],
    ['pusty napis', ''],
    ['zero', 0],
    ['fałsz', false],
  ])('uszkodzone dane zgłaszają błąd: %s', async (_, appearance) => {
    const { id } = await logIn(appearance);

    await expect(findAppearance(id)).rejects.toThrow();
  });
});
