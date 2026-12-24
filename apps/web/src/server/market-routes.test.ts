import { randomUUID } from 'node:crypto';
import { inspect } from 'node:util';
import { commandLog, farm } from '@osada/db';
import { insertFarm } from '@osada/db/testing';
import { type Command, createFarmState, type FarmState, saleTotal } from '@osada/game-core';
import type { CropId } from '@osada/game-data';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BASE_URL, MARKET_SEED, openTestDb, setAuthEnv } from '../../test/auth';
import { invalidSessions, registerAccount } from '../../test/player';
import { POST } from '../app/api/commands/route';
import { GET as getFarm } from '../app/api/farm/route';
import { GET } from '../app/api/market/route';

// Wzór ceny z docs/specs/04-ekonomia.md, sekcja „Rynek”. Losowania i wydarzenia dla ziarna
// testowego są policzone niezależnie w packages/game-core/src/market.test.ts.
const HOUR = 60 * 60 * 1000;
/** Początek godziny rynku nr 500 000. Cały plik działa w tej chwili, bo ceny zależą od godziny. */
const T0 = 1_800_000_000_000;
/** Rynek godziny 500 001, przed nasyceniem. */
const NEXT_HOUR = {
  nextChangeAt: T0 + 2 * HOUR,
  crops: {
    grain: { price: 19, trend: -1, factor: 18_500 },
    potato: { price: 19, trend: -1, factor: 13_700 },
    carrot: { price: 28, trend: 1, factor: 15_500 },
    tomato: { price: 43, trend: -1, factor: 18_900 },
  },
};

const db = openTestDb();

let logs: string[] = [];
beforeAll(setAuthEnv);
beforeEach(() => {
  // Tylko `Date`: baza i blokady potrzebują prawdziwych timerów.
  vi.useFakeTimers({ toFake: ['Date'], now: T0 });
  vi.stubEnv('DEV_PREVIEW', undefined);
  logs = [];
  for (const level of ['debug', 'info', 'log', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => {
      logs.push(args.map((arg) => inspect(arg, { depth: 10 })).join(' '));
    });
  }
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await db.$client.end();
});

type Player = Awaited<ReturnType<typeof registerAccount>>;
type Headers = Record<string, string>;

/** Konto z farmą i podanymi plonami. */
async function playerWith(products: Partial<Record<CropId, number>>): Promise<Player> {
  const player = await registerAccount(db);
  const state = createFarmState(T0);
  await insertFarm(db, {
    userId: player.id,
    schemaVersion: state.schemaVersion,
    state: {
      ...state,
      inventory: { ...state.inventory, products: { ...state.inventory.products, ...products } },
    },
  });
  return player;
}

const readMarket = ({ cookie }: { cookie: string }, headers: Headers = {}) =>
  GET(new Request(`${BASE_URL}/api/market`, { headers: { cookie, ...headers } }));

const send = ({ cookie }: { cookie: string }, body: unknown, headers: Headers = {}) =>
  POST(
    new Request(`${BASE_URL}/api/commands`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE_URL, cookie, ...headers },
      body: JSON.stringify(body),
    }),
  );

const envelope = (command: Command, revision = 0) => ({
  commandId: randomUUID() as string,
  revision,
  command,
});

const sell = (cropId: CropId, amount: number, revision = 0) =>
  envelope({ type: 'sell', cropId, amount }, revision);

type CropQuote = { price: number; trend: number; factor: number };
type Body = {
  state: FarmState;
  farmId: string;
  revision: number;
  serverTime: number;
  market: { nextChangeAt: number; crops: Record<CropId, CropQuote> };
};

const SNAPSHOT = {
  state: expect.any(Object),
  farmId: expect.any(String),
  revision: expect.any(Number),
  serverTime: expect.any(Number),
};

/** Sprawdza status 200, brak pamięci podręcznej i dokładny zestaw pól; zwraca treść. */
async function expectBody(response: Response, extra: object): Promise<Body> {
  const body = await response.json();
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(body).toEqual({ ...SNAPSHOT, ...extra });
  return body;
}

const expectMarket = async (response: Response) =>
  expectBody(response, { market: expect.any(Object) });

const expectSale = async (response: Response, sale: { amount: number; coins: number }) =>
  expectBody(response, { market: expect.any(Object), sale });

async function storedFarm({ id }: Player) {
  const [row] = await db.select().from(farm).where(eq(farm.userId, id));
  if (!row) throw new Error('Brak farmy');
  const log = await db.select().from(commandLog).where(eq(commandLog.farmId, row.id));
  return { row, log };
}

describe('GET /api/market', () => {
  it('nowy gracz dostaje farmę startową i ceny bez nasycenia', async () => {
    const player = await registerAccount(db);
    vi.setSystemTime(T0 + HOUR);

    const body = await expectMarket(await readMarket(player));

    expect(body).toMatchObject({ revision: 0, serverTime: T0 + HOUR, state: { coins: 50 } });
    expect(body.market).toEqual(NEXT_HOUR);
  });

  it.each(invalidSessions)('$name daje 401', async ({ cookie }) => {
    const response = await readMarket({ cookie });

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ code: 'UNAUTHORIZED' });
    expect(response.headers.get('cache-control')).toBe('no-store');
  });

  it('GET /api/farm nie zmienia kształtu', async () => {
    const { cookie } = await registerAccount(db);
    const request = new Request(`${BASE_URL}/api/farm`, { headers: { cookie } });

    await expectBody(await getFarm(request), {});
  });
});

describe('sprzedaż', () => {
  it('daje sztuki, monety, nowy stan i cenę po nasyceniu', async () => {
    const player = await playerWith({ grain: 7 });

    const body = await expectSale(await send(player, sell('grain', 5)), { amount: 5, coins: 100 });

    // Mnożnik 1,115: 22 + 21 + 20 + 19 + 18; szósta sztuka po 17.
    expect(body).toMatchObject({
      revision: 1,
      serverTime: T0,
      state: { coins: 150, inventory: { products: { grain: 2 } } },
      market: { nextChangeAt: T0 + HOUR, crops: { grain: { price: 17, factor: 22_300 } } },
    });
    const read = await expectMarket(await readMarket(player));
    expect(read).toMatchObject({ revision: 1, state: body.state, market: body.market });
  });

  it('odczyt rynku wystarcza do policzenia zapłaty za N sztuk z nasyceniem', async () => {
    const player = await playerWith({ tomato: 15 });
    await send(player, sell('tomato', 3));
    // Część nasycenia już zniknęła.
    vi.setSystemTime(T0 + HOUR / 4);
    const { state, serverTime, market } = await expectMarket(await readMarket(player));

    const total = saleTotal(state, 'tomato', 12, market.crops.tomato.factor, serverTime);

    await expectSale(await send(player, sell('tomato', 12, 1)), { amount: 12, coins: total });
  });

  it('po zmianie godziny między odczytem a sprzedażą liczy cenę serwera', async () => {
    const player = await playerWith({ grain: 2 });
    const read = await expectMarket(await readMarket(player));
    expect(read.market.crops.grain.price).toBe(22);
    vi.setSystemTime(T0 + HOUR);

    const body = await expectSale(await send(player, sell('grain', 2)), { amount: 2, coins: 37 });

    // Mnożnik 0,925: 19 + 18, a trzecia sztuka po 17.
    expect(body.state.coins).toBe(87);
    expect(body.market).toEqual({
      ...NEXT_HOUR,
      crops: { ...NEXT_HOUR.crops, grain: { price: 17, trend: -1, factor: 18_500 } },
    });
  });

  it('zegar testowy przesuwa ceny odczytu i sprzedaży', async () => {
    vi.stubEnv('DEV_PREVIEW', '1');
    const shifted = { 'x-test-clock-offset-ms': String(HOUR) };
    const player = await playerWith({ grain: 1 });

    expect((await expectMarket(await readMarket(player, shifted))).market).toEqual(NEXT_HOUR);
    const response = await send(player, sell('grain', 1), shifted);
    const { market } = await expectSale(response, { amount: 1, coins: 19 });
    expect(market.nextChangeAt).toBe(NEXT_HOUR.nextChangeAt);
  });

  it('powtórzona po zmianie godziny zwraca pierwszy wynik z bieżącym rynkiem', async () => {
    const player = await playerWith({ grain: 7 });
    const command = sell('grain', 5);
    const sale = { amount: 5, coins: 100 };
    await expectSale(await send(player, command), sale);
    // Po dwóch godzinach nasycenia już nie ma; godzina 500 015 ma ceny z market.test.ts.
    vi.setSystemTime(T0 + 15 * HOUR);

    const body = await expectSale(await send(player, command), sale);

    expect(body).toMatchObject({
      revision: 1,
      serverTime: T0 + 15 * HOUR,
      state: { coins: 150, inventory: { products: { grain: 2 } } },
      market: {
        nextChangeAt: T0 + 16 * HOUR,
        crops: { grain: { price: 27, trend: 0, factor: 26_600 } },
      },
    });
    expect((await storedFarm(player)).log).toHaveLength(1);
  });

  it('inne komendy nie zwracają rynku ani sprzedaży', async () => {
    const player = await registerAccount(db);

    await expectBody(await send(player, envelope({ type: 'buySeeds', cropId: 'grain' })), {});
  });

  it.each([
    { name: 'za mało plonów', amount: 3, revision: 0, status: 422, code: 'notEnoughProducts' },
    { name: 'stara rewizja', amount: 1, revision: 1, status: 409, code: 'STALE_REVISION' },
  ])('odmowa, $name: sam stan, bez rynku', async ({ amount, revision, status, code }) => {
    const player = await playerWith({ grain: 2 });
    const before = await storedFarm(player);

    const response = await send(player, sell('grain', amount, revision));

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ ...SNAPSHOT, code });
    expect(await storedFarm(player)).toEqual(before);
  });
});

describe('wielu graczy', () => {
  it('rynek jest wspólny, a nasycenie osobne', async () => {
    const seller = await playerWith({ tomato: 4 });
    const other = await playerWith({ tomato: 4 });
    const before = (await expectMarket(await readMarket(other))).market;
    expect((await expectMarket(await readMarket(seller))).market).toEqual(before);
    expect(before.crops.tomato).toMatchObject({ price: 46, factor: 20_600 });

    // 45 × 1,03 i każda kolejna o 2,25 mniej: 46 + 44 + 42 + 40
    const sale = { amount: 4, coins: 172 };
    const sold = await expectSale(await send(seller, sell('tomato', 4)), sale);

    // 45 × (1,03 − 0,2)
    expect(sold.market).toEqual({
      ...before,
      crops: { ...before.crops, tomato: { ...before.crops.tomato, price: 37 } },
    });
    expect((await expectMarket(await readMarket(other))).market).toEqual(before);
    await expectSale(await send(other, sell('tomato', 4)), sale);
  });
});

describe('ziarno rynku', () => {
  it('nie trafia do odpowiedzi ani logów, także przy błędach', async () => {
    const player = await playerWith({ grain: 5 });
    const { row } = await storedFarm(player);
    const command = sell('grain', 1);
    const responses = [
      await readMarket(player),
      await readMarket({ cookie: '' }),
      await send(player, command),
      await send(player, command),
      await send(player, sell('grain', 1)),
      await send(player, sell('grain', 100, 1)),
      await send(player, sell('grain', 0, 1)),
    ];
    await db.execute(
      sql.raw(`
        create function fail_sale() returns trigger language plpgsql
          as $$ begin raise exception 'awaria'; end $$;
        create trigger fail_sale before insert on command_log
          for each row when (new.farm_id = '${row.id}') execute function fail_sale();
      `),
    );
    try {
      responses.push(await send(player, sell('grain', 1, 1)));
    } finally {
      await db.execute(sql.raw('drop function fail_sale() cascade'));
    }
    await db.update(farm).set({ state: {} }).where(eq(farm.id, row.id));
    responses.push(await readMarket(player));

    expect(responses.map(({ status }) => status)).toEqual([
      200, 401, 200, 200, 409, 422, 400, 500, 500,
    ]);
    expect(logs).not.toEqual([]);
    const texts = await Promise.all(
      responses.map(async (response) =>
        JSON.stringify([...response.headers, await response.text()]),
      ),
    );
    const output = [...texts, ...logs].join('\n');
    // Także fragment ziarna jest wyciekiem.
    for (let start = 0; start + 8 <= MARKET_SEED.length; start++) {
      expect(output).not.toContain(MARKET_SEED.slice(start, start + 8));
    }
  });
});
