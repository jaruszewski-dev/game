import { inspect } from 'node:util';
import { sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { authRequest, openTestDb, setAuthEnv } from '../../../test/auth';
import {
  characterRequest,
  invalidSessions,
  registerAccount,
  storedAppearance,
} from '../../../test/player';
import { POST } from '../../app/api/character/route';
import { getAuth } from '../../auth/server';

const db = openTestDb();

beforeAll(setAuthEnv);
afterEach(() => vi.restoreAllMocks());
afterAll(async () => {
  await db.$client.end();
});

const bun = { gender: 'female', hairstyle: 'bun', hairColor: '#a1b2c3' };
const curly = { gender: 'male', hairstyle: 'curly', hairColor: '#102030' };

describe('POST /api/character', () => {
  it('zapisuje wygląd na koncie gracza i tylko na nim', async () => {
    const player = await registerAccount(db);
    const other = await registerAccount(db);

    const response = await POST(characterRequest(player.cookie, bun));

    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expect(await storedAppearance(db, player.id)).toEqual(bun);
    expect(await storedAppearance(db, other.id)).toBeNull();
  });

  it('zapisuje oczyszczone dane: kolor małymi literami, bez obcych pól', async () => {
    const { id, cookie } = await registerAccount(db);

    const body = { ...bun, hairColor: '#A1B2C3', userId: 'inny', coins: 999 };
    expect((await POST(characterRequest(cookie, body))).status).toBe(204);

    expect(await storedAppearance(db, id)).toEqual(bun);
  });

  it.each([
    ['nieznana płeć', { ...bun, gender: 'robot' }],
    ['nieznana fryzura', { ...bun, hairstyle: 'mohawk' }],
    ['fryzura drugiej płci', { ...bun, hairstyle: 'curly' }],
    ['zły kolor', { ...bun, hairColor: 'red' }],
    ['brak koloru', { gender: 'female', hairstyle: 'bun' }],
    ['wygląd w dodatkowym polu', { appearance: bun }],
    ['tablica', [bun]],
    ['null', null],
    ['zepsuty JSON', '{"gender":'],
    ['pusta treść', ''],
    ['treść ponad limit', { ...bun, padding: 'x'.repeat(2000) }],
  ])('odrzuca: %s', async (_, body) => {
    const { id, cookie } = await registerAccount(db);

    const response = await POST(characterRequest(cookie, body));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ code: 'INVALID_REQUEST' });
    expect(await storedAppearance(db, id)).toBeNull();
  });

  it('po odrzuceniu można wysłać poprawny wygląd', async () => {
    const { id, cookie } = await registerAccount(db);
    await POST(characterRequest(cookie, { ...bun, hairColor: 'red' }));

    expect((await POST(characterRequest(cookie, bun))).status).toBe(204);
    expect(await storedAppearance(db, id)).toEqual(bun);
  });

  it('odrzuca drugi zapis i zostawia pierwszy', async () => {
    const { id, cookie } = await registerAccount(db);
    await POST(characterRequest(cookie, bun));

    const second = await POST(characterRequest(cookie, curly));

    expect(second.status).toBe(409);
    expect(await second.json()).toEqual({ code: 'CHARACTER_EXISTS' });
    expect(await storedAppearance(db, id)).toEqual(bun);
  });

  it.each(invalidSessions)('$name daje 401', async ({ cookie }) => {
    const response = await POST(characterRequest(cookie, bun));

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'UNAUTHORIZED' });
  });

  it('błąd bazy nie ujawnia parametrów zapytania', async () => {
    const { id, cookie } = await registerAccount(db);
    // Wyzwalacz psuje zapis tylko tego konta; równoległe testy używają tej samej tabeli.
    await db.execute(
      sql.raw(`
        create function fail_character() returns trigger language plpgsql as
          $$ begin raise exception 'tajny szczegol'; end $$;
        create trigger fail_character before update on "user"
          for each row when (old.id = '${id}') execute function fail_character();
      `),
    );
    const outputs: unknown[] = [];
    for (const level of ['debug', 'info', 'log', 'warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation((...args) => void outputs.push(args));
    }

    const result = await POST(characterRequest(cookie, bun)).catch((error: unknown) => error);

    if (result instanceof Response) {
      expect(result.status).toBe(500);
      outputs.push(await result.text());
    } else {
      expect(result).toBeInstanceOf(Error);
      outputs.push(result);
    }
    const output = inspect(outputs, { depth: 10 });
    for (const secret of [id, bun.hairColor, 'params', 'tajny szczegol']) {
      expect(output).not.toContain(secret);
    }
    expect(await storedAppearance(db, id)).toBeNull();
  });
});

/** Uchwyt biblioteki z pominięciem listy ścieżek z `/api/auth`: obrona nie może wisieć tylko na niej. */
describe('Better Auth nie zapisuje wyglądu', () => {
  it.each([
    ['przed kreatorem', null],
    ['po kreatorze', bun],
  ])('update-user %s', async (_, before) => {
    const { id, cookie } = await registerAccount(db);
    if (before) await POST(characterRequest(cookie, before));

    await getAuth().handler(
      authRequest('update-user', { name: 'Nowa', appearance: curly }, { cookie }),
    );

    expect(await storedAppearance(db, id)).toEqual(before);
  });

  it('rejestracja', async () => {
    const { id } = await registerAccount(db, { appearance: curly });

    expect(await storedAppearance(db, id)).toBeNull();
  });
});
