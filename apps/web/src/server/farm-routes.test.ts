import { randomUUID } from 'node:crypto';
import { inspect } from 'node:util';
import { commandLog, farm, user } from '@osada/db';
import { insertFarm } from '@osada/db/testing';
import {
  type Command,
  type CommandErrorCode,
  createFarmState,
  type FarmObject,
  type FarmState,
  settleFarm,
} from '@osada/game-core';
import { eq, sql } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  authRequest,
  BASE_URL,
  newEmail,
  openTestDb,
  PASSWORD,
  sessionCookieOf,
  setAuthEnv,
} from '../../test/auth';
import { POST as authPost } from '../app/api/auth/[...all]/route';
import { POST } from '../app/api/commands/route';
import { GET } from '../app/api/farm/route';

// Koszty i czasy z docs/specs/01-rozgrywka.md, ceny i poziomy z 04-ekonomia.md.
const HOUR = 60 * 60 * 1000;
const MAX_BODY_BYTES = 4096;
/** Puste pole mapy startowej. */
const FIELD = { x: 4, y: 21 };
const BUY_GRAIN: Command = { type: 'buySeeds', cropId: 'grain' };
const TILL: Command = { type: 'till', ...FIELD };

const db = openTestDb();

beforeAll(setAuthEnv);
beforeEach(() => {
  vi.stubEnv('DEV_PREVIEW', undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
afterAll(async () => {
  await db.$client.end();
});

type Player = { userId: string; cookie: string };

async function register(): Promise<Player> {
  const email = newEmail();
  const response = await authPost(
    authRequest('sign-up/email', { name: '', email, password: PASSWORD }),
  );
  const row = await db.query.user.findFirst({ where: (table, { eq }) => eq(table.email, email) });
  if (!row) throw new Error('Rejestracja nie założyła konta');
  return { userId: row.id, cookie: sessionCookieOf(response) };
}

type Headers = Record<string, string>;

const getFarm = ({ cookie }: Pick<Player, 'cookie'>, headers: Headers = {}, query = '') =>
  GET(new Request(`${BASE_URL}/api/farm${query}`, { headers: { cookie, ...headers } }));

const postBody = (
  { cookie }: Pick<Player, 'cookie'>,
  body: BodyInit | null,
  headers: Headers = {},
) =>
  POST(
    new Request(`${BASE_URL}/api/commands`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: BASE_URL, cookie, ...headers },
      body,
      // Wymagane przez fetch przy treści podanej strumieniem.
      ...(body instanceof ReadableStream ? { duplex: 'half' } : {}),
    }),
  );

const envelope = (command: Command, revision = 0) => ({
  commandId: randomUUID() as string,
  revision,
  command,
});

const send = (player: Pick<Player, 'cookie'>, body: unknown, headers: Headers = {}) =>
  postBody(player, JSON.stringify(body), headers);

type Snapshot = { farmId: string; state: FarmState; revision: number; serverTime: number };

/** Sprawdza status, brak pamięci podręcznej i dokładny zestaw pól; zwraca treść. */
async function expectSnapshot(
  response: Response,
  status: number,
  code?: string,
): Promise<Snapshot> {
  const body = await response.json();
  expect({ status: response.status, code: body.code }).toEqual({ status, code });
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(body).toEqual({
    ...(code === undefined ? {} : { code }),
    farmId: expect.stringMatching(/^[0-9a-f-]{36}$/),
    state: expect.any(Object),
    revision: expect.any(Number),
    serverTime: expect.any(Number),
  });
  return body;
}

async function expectCode(response: Response, status: number, code: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ code });
  expect(response.headers.get('cache-control')).toBe('no-store');
}

async function storedFarm({ userId }: Pick<Player, 'userId'>) {
  const rows = await db.select().from(farm).where(eq(farm.userId, userId));
  expect(rows).toHaveLength(1);
  const row = rows[0] as (typeof rows)[number];
  const log = await db.select().from(commandLog).where(eq(commandLog.farmId, row.id));
  return { row, log };
}

const seedFarm = ({ userId }: Player, state: object, revision = 0) =>
  insertFarm(db, { userId, state, revision });

describe('GET /api/farm', () => {
  it('pierwszy odczyt zakłada farmę startową', async () => {
    const player = await register();
    const before = Date.now();

    const { state, revision, serverTime } = await expectSnapshot(await getFarm(player), 200);

    expect(revision).toBe(0);
    expect(state).toMatchObject({ coins: 50, xp: 0, energy: { value: 20 } });
    expect(serverTime).toBeGreaterThanOrEqual(before);
    expect(serverTime).toBeLessThanOrEqual(Date.now());
    expect((await storedFarm(player)).row).toMatchObject({ revision: 0, state });
  });

  it('równoczesne pierwsze odczyty zakładają jedną farmę', async () => {
    const player = await register();

    const responses = await Promise.all(Array.from({ length: 5 }, () => getFarm(player)));

    const { row } = await storedFarm(player);
    for (const response of responses) {
      expect(await expectSnapshot(response, 200)).toMatchObject({ revision: 0, state: row.state });
    }
  });

  it('bez sesji daje 401', async () => {
    await expectCode(await getFarm({ cookie: '' }), 401, 'UNAUTHORIZED');
  });
});

describe('POST /api/commands', () => {
  it('wykonuje komendę, a kolejny odczyt pokazuje jej skutek', async () => {
    const player = await register();
    await getFarm(player);
    const before = Date.now();

    const result = await expectSnapshot(await send(player, envelope(BUY_GRAIN)), 200);

    expect(result.revision).toBe(1);
    expect(result.state).toMatchObject({ coins: 35, inventory: { seeds: { grain: 1 } } });
    expect(result.serverTime).toBeGreaterThanOrEqual(before);
    expect(result.serverTime).toBeLessThanOrEqual(Date.now());
    const read = await expectSnapshot(await getFarm(player), 200);
    expect(read).toMatchObject({ revision: 1, state: result.state });
  });

  it('powtórzona komenda daje 200 i nie działa drugi raz', async () => {
    const player = await register();
    const command = envelope(BUY_GRAIN);
    const first = await expectSnapshot(await send(player, command), 200);

    const second = await expectSnapshot(await send(player, command), 200);

    expect(second).toMatchObject({ revision: 1, state: first.state });
    expect((await storedFarm(player)).log).toHaveLength(1);
  });

  it.each([1, 3])('rewizja %i zamiast 2 daje 409 z bieżącym stanem', async (revision) => {
    const player = await register();
    await seedFarm(player, { ...createFarmState(Date.now()), coins: 40 }, 2);
    const before = await storedFarm(player);

    const body = await expectSnapshot(
      await send(player, envelope(BUY_GRAIN, revision)),
      409,
      'STALE_REVISION',
    );

    expect(body).toMatchObject({ revision: 2, state: { coins: 40 } });
    expect(await storedFarm(player)).toEqual(before);
  });

  it('dwie karty z tą samą rewizją: jedna dostaje 200, druga 409', async () => {
    const player = await register();
    await getFarm(player);

    const responses = await Promise.all([
      send(player, envelope(BUY_GRAIN)),
      send(player, envelope(BUY_GRAIN)),
    ]);

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 409]);
    const { row, log } = await storedFarm(player);
    expect(row).toMatchObject({ revision: 1, state: { coins: 35 } });
    expect(log).toHaveLength(1);
  });

  it('bez sesji daje 401, także z niepoprawną treścią', async () => {
    await expectCode(await send({ cookie: '' }, envelope(BUY_GRAIN)), 401, 'UNAUTHORIZED');
    await expectCode(await postBody({ cookie: '' }, '{'), 401, 'UNAUTHORIZED');
  });
});

describe('POST /api/commands: odmowy z zasad gry', () => {
  const NOW = Date.now();
  const OBSTACLE: FarmObject = { id: 1, type: 'obstacle', obstacleId: 'bush', x: 1, y: 1 };
  const bed = (crop: { cropId: 'grain'; grownAt: number } | null): FarmObject => ({
    id: 2,
    type: 'bed',
    ...FIELD,
    crop,
  });
  const queueOf = (length: number): FarmState['queue'] => ({
    startedAt: NOW,
    nextActionId: length + 1,
    actions: Array.from({ length }, (_, index) => ({
      id: index + 1,
      energyCost: 1,
      durationMs: HOUR,
      command: { type: 'till', x: FIELD.x + index, y: FIELD.y },
    })),
  });
  const sow: Command = { type: 'sow', ...FIELD, cropId: 'grain' };
  const farFuture = NOW + 24 * HOUR;
  /** 5 pełnych slotów po 30 sztuk. */
  const FULL_INVENTORY: FarmState['inventory'] = {
    seeds: { grain: 60, potato: 0, carrot: 0, tomato: 0 },
    products: { grain: 90, potato: 0, carrot: 0, tomato: 0 },
  };

  // Typ pilnuje, żeby każdy kod odmowy miał swój przypadek.
  const cases: Record<CommandErrorCode, { command: Command; changes?: Partial<FarmState> }> = {
    queueFull: { command: { type: 'till', x: 1, y: 21 }, changes: { queue: queueOf(3) } },
    tileBusy: { command: TILL, changes: { queue: queueOf(1) } },
    tileLocked: { command: { type: 'till', x: 24, y: 0 } },
    tileBuiltOver: { command: { type: 'till', x: 2, y: 17 } },
    noObstacle: { command: { type: 'clear', ...FIELD } },
    tileNotEmpty: { command: { type: 'till', x: 1, y: 1 } },
    noBed: { command: sow },
    bedOccupied: {
      command: sow,
      changes: { objects: [bed({ cropId: 'grain', grownAt: farFuture })] },
    },
    notGrown: {
      command: { type: 'harvest', ...FIELD },
      changes: { objects: [bed({ cropId: 'grain', grownAt: farFuture })] },
    },
    noSeeds: { command: sow, changes: { objects: [bed(null)] } },
    levelTooLow: { command: { type: 'buySeeds', cropId: 'tomato' }, changes: { coins: 1000 } },
    notEnoughProducts: { command: { type: 'sell', cropId: 'grain', amount: 1 } },
    notEnoughCoins: { command: BUY_GRAIN, changes: { coins: 14 } },
    notEnoughEnergy: { command: TILL, changes: { energy: { value: 0, regenFrom: NOW } } },
    actionNotFound: { command: { type: 'cancelAction', actionId: 1 } },
    inventoryFull: { command: BUY_GRAIN, changes: { inventory: FULL_INVENTORY } },
  };
  const harvestWithoutRoom = {
    code: 'inventoryFull',
    command: { type: 'harvest', ...FIELD } as const,
    changes: { inventory: FULL_INVENTORY, objects: [bed({ cropId: 'grain', grownAt: NOW })] },
  };

  it.each([
    ...Object.entries(cases).map(([code, value]) => ({ code, ...value })),
    harvestWithoutRoom,
  ])(
    '$code ($command.type) daje 422 ze stanem i niczego nie zapisuje',
    async ({ code, command, changes }) => {
      const player = await register();
      const state: FarmState = {
        ...createFarmState(NOW),
        nextObjectId: 10,
        objects: [OBSTACLE],
        ...changes,
      };
      await seedFarm(player, state, 2);
      const before = await storedFarm(player);

      const body = await expectSnapshot(await send(player, envelope(command, 2)), 422, code);

      expect(body.revision).toBe(2);
      expect(body.state).toEqual(settleFarm(state, body.serverTime));
      expect(await storedFarm(player)).toEqual(before);
    },
  );
});

describe('POST /api/commands: niepoprawne żądanie', () => {
  const valid = envelope(BUY_GRAIN);
  const { commandId: _commandId, ...withoutCommandId } = valid;
  const { revision: _revision, ...withoutRevision } = valid;
  const { command: _command, ...withoutCommand } = valid;

  it.each<[string, string]>([
    ['pusta treść', ''],
    ['uszkodzony JSON', '{"commandId":'],
    ...Object.entries({
      null: null,
      'brak commandId': withoutCommandId,
      'brak revision': withoutRevision,
      'brak command': withoutCommand,
      'commandId spoza UUID': { ...valid, commandId: 'abc' },
      'ujemna revision': { ...valid, revision: -1 },
      'ułamkowa revision': { ...valid, revision: 0.5 },
      'revision jako tekst': { ...valid, revision: '0' },
      'komenda bez zagnieżdżenia': { ...withoutCommand, ...BUY_GRAIN },
      'nieznana komenda': { ...valid, command: { type: 'addCoins', amount: 100 } },
      'sprzedaż zera sztuk': { ...valid, command: { type: 'sell', cropId: 'grain', amount: 0 } },
      'cena od klienta': {
        ...valid,
        command: { type: 'sell', cropId: 'grain', amount: 1, price: 1000 },
      },
      'mnożniki od klienta': {
        ...valid,
        command: { type: 'sell', cropId: 'grain', amount: 1 },
        factors: { grain: 42_000 },
      },
      'wynik w komendzie': { ...valid, command: { ...BUY_GRAIN, coins: 1000 } },
      'stan od klienta': { ...valid, state: { coins: 1000 } },
      'czas od klienta': { ...valid, now: 0 },
      'farmId spoza UUID': { ...valid, farmId: 'abc' },
      'cudzy userId': { ...valid, userId: randomUUID() },
    }).map(([name, body]): [string, string] => [name, JSON.stringify(body)]),
  ])('%s daje 400 i niczego nie zmienia', async (_name, body) => {
    const player = await register();
    await getFarm(player);
    const before = await storedFarm(player);

    await expectCode(await postBody(player, body), 400, 'INVALID_REQUEST');

    expect(await storedFarm(player)).toEqual(before);
  });

  it('treść o rozmiarze 4 KB przechodzi, a o bajt większa daje 413', async () => {
    const player = await register();
    const body = JSON.stringify(envelope(BUY_GRAIN));

    await expectCode(
      await postBody(player, body.padEnd(MAX_BODY_BYTES + 1)),
      413,
      'PAYLOAD_TOO_LARGE',
    );
    await expectSnapshot(await postBody(player, body.padEnd(MAX_BODY_BYTES)), 200);
  });

  it('limit liczy bajty, nie znaki', async () => {
    const player = await register();
    const body = JSON.stringify({ ...valid, note: 'ż'.repeat(MAX_BODY_BYTES / 2) });
    expect(body.length).toBeLessThan(MAX_BODY_BYTES);

    await expectCode(await postBody(player, body), 413, 'PAYLOAD_TOO_LARGE');
  });

  it('przerywa czytanie za długiego strumienia', async () => {
    const player = await register();
    const TOTAL_CHUNKS = 1000;
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(new Uint8Array(1024).fill(32));
        if (sent === TOTAL_CHUNKS) controller.close();
      },
    });

    await expectCode(await postBody(player, stream), 413, 'PAYLOAD_TOO_LARGE');

    expect(sent).toBeLessThan(TOTAL_CHUNKS / 10);
  });
});

describe('cudza farma', () => {
  it('gracz widzi i zmienia tylko swoją', async () => {
    const owner = await register();
    const intruder = await register();
    const { id: farmId } = await seedFarm(owner, { ...createFarmState(Date.now()), coins: 999 }, 7);
    const before = await storedFarm(owner);

    const query = `?userId=${owner.userId}&farmId=${farmId}`;
    const read = await expectSnapshot(await getFarm(intruder, {}, query), 200);
    expect(read).toMatchObject({ revision: 0, state: { coins: 50 } });

    await expectSnapshot(await send(intruder, envelope(BUY_GRAIN, 7)), 409, 'STALE_REVISION');
    const bought = await expectSnapshot(await send(intruder, envelope(BUY_GRAIN)), 200);
    expect(bought).toMatchObject({ revision: 1, state: { coins: 35 } });

    expect(await storedFarm(owner)).toEqual(before);
  });
});

describe('farma zapisana na mapie 32x32', () => {
  const APPEARANCE = { body: 'b', hair: 'long' };

  /** Farma sprzed zmiany mapy na koncie z postacią, otwarta w karcie, która zna jej `farmId`. */
  async function playerWithOldFarm(schemaVersion: number) {
    const player = await register();
    await db.update(user).set({ appearance: APPEARANCE }).where(eq(user.id, player.userId));
    const { id: oldId } = await insertFarm(db, {
      userId: player.userId,
      schemaVersion,
      revision: 3,
      state: {
        ...createFarmState(Date.now()),
        schemaVersion,
        coins: 999,
        xp: 84,
        unlockedAreas: [{ x: 0, y: 0, width: 32, height: 32 }],
      },
    });
    return { player, oldId };
  }

  const accountOf = ({ userId }: Player) => db.select().from(user).where(eq(user.id, userId));

  const expectFresh = (snapshot: Snapshot, oldId: string) => {
    expect(snapshot.farmId).not.toBe(oldId);
    expect(snapshot).toMatchObject({
      revision: 0,
      state: {
        schemaVersion: 4,
        coins: 50,
        xp: 0,
        energy: { value: 20 },
        unlockedAreas: [{ x: 0, y: 0, width: 24, height: 24 }],
      },
    });
  };

  it.each([1, 2])(
    'wersja %i: odczyt daje nową farmę, a sesja i postać działają dalej',
    async (version) => {
      const { player, oldId } = await playerWithOldFarm(version);
      const account = await accountOf(player);

      const first = await expectSnapshot(await getFarm(player), 200);
      expectFresh(first, oldId);
      const bought = await expectSnapshot(
        await send(player, { ...envelope(BUY_GRAIN), farmId: first.farmId }),
        200,
      );
      const second = await expectSnapshot(await getFarm(player), 200);

      expect(second).toMatchObject({ farmId: first.farmId, revision: 1, state: bought.state });
      expect(await accountOf(player)).toEqual(account);
      expect(account).toMatchObject([{ appearance: APPEARANCE }]);
    },
  );

  it('stara karta: komenda i jej ponowienie dają 409 i nic nie zmieniają na nowej farmie', async () => {
    const { player, oldId } = await playerWithOldFarm(2);
    const stale = { ...envelope(BUY_GRAIN, 3), farmId: oldId };

    const first = await expectSnapshot(await send(player, stale), 409, 'FARM_CHANGED');
    expectFresh(first, oldId);
    const before = await storedFarm(player);
    expect(before.row.id).toBe(first.farmId);

    for (const revision of [3, 0]) {
      const again = await expectSnapshot(
        await send(player, { ...stale, revision }),
        409,
        'FARM_CHANGED',
      );
      expect(again.farmId).toBe(first.farmId);
    }
    expect(await storedFarm(player)).toEqual(before);
    expect(before.log).toEqual([]);
  });

  it('równoczesne odczyty i komendy starej karty zakładają jedną farmę', async () => {
    const { player, oldId } = await playerWithOldFarm(2);
    const stale = () => send(player, { ...envelope(BUY_GRAIN, 0), farmId: oldId });

    const responses = await Promise.all([
      getFarm(player),
      stale(),
      getFarm(player),
      stale(),
      getFarm(player),
    ]);

    expect(responses.map(({ status }) => status)).toEqual([200, 409, 200, 409, 200]);
    const { row, log } = await storedFarm(player);
    for (const response of responses) {
      const snapshot: Snapshot = await response.json();
      expectFresh(snapshot, oldId);
      expect(snapshot.farmId).toBe(row.id);
    }
    expect(log).toEqual([]);
  });
});

describe('zmiana konta w innej karcie', () => {
  /** Karta zna farmę A, a ciasteczko należy już do B. */
  async function switchAccounts(revision: number) {
    const [a, b] = [await register(), await register()];
    const { id: farmA } = await seedFarm(a, createFarmState(Date.now()), revision);
    const { id: farmB } = await seedFarm(b, createFarmState(Date.now()));
    return { a, b, farmA, farmB };
  }

  it.each([0, 1])('komenda dla farmy A z rewizją %i nie działa na B', async (revision) => {
    const { a, b, farmA, farmB } = await switchAccounts(revision);
    const before = [await storedFarm(a), await storedFarm(b)];

    const body = await expectSnapshot(
      await send(b, { ...envelope(BUY_GRAIN, revision), farmId: farmA }),
      409,
      'FARM_CHANGED',
    );

    expect(body).toMatchObject({ farmId: farmB, revision: 0, state: { coins: 50 } });
    expect([await storedFarm(a), await storedFarm(b)]).toEqual(before);
  });

  it('ponowiona po zmianie koperta nie działa na B', async () => {
    const { a, b, farmA } = await switchAccounts(0);
    const frozen = { ...envelope(BUY_GRAIN), farmId: farmA };
    await expectSnapshot(await send(a, frozen), 200);

    await expectSnapshot(await send(b, frozen), 409, 'FARM_CHANGED');

    expect((await storedFarm(b)).log).toEqual([]);
    // Po powrocie na konto A to zwykła powtórka.
    expect(await expectSnapshot(await send(a, frozen), 200)).toMatchObject({ revision: 1 });
  });
});

describe('zegar testowy', () => {
  const shifted = { 'x-test-clock-offset-ms': String(HOUR) };

  it('bez flagi nagłówek nie przesuwa czasu w odczycie ani w komendzie', async () => {
    const player = await register();
    await expectSnapshot(await send(player, envelope(TILL)), 200);

    const responses = [
      await getFarm(player, shifted),
      await send(player, envelope(BUY_GRAIN, 1), shifted),
    ];

    for (const response of responses) {
      const { state, serverTime } = await expectSnapshot(response, 200);
      expect(serverTime).toBeLessThanOrEqual(Date.now());
      expect(state.queue.actions).toHaveLength(1);
    }
  });

  it('z flagą niepoprawny nagłówek daje 400 i nie wykonuje komendy', async () => {
    vi.stubEnv('DEV_PREVIEW', '1');
    const player = await register();
    await getFarm(player);
    const invalid = { 'x-test-clock-offset-ms': '-1' };

    await expectCode(await getFarm(player, invalid), 400, 'INVALID_REQUEST');
    await expectCode(await send(player, envelope(BUY_GRAIN), invalid), 400, 'INVALID_REQUEST');

    expect((await storedFarm(player)).row.revision).toBe(0);
  });

  it('z flagą przesuwa tylko żądanie z nagłówkiem', async () => {
    vi.stubEnv('DEV_PREVIEW', '1');
    const player = await register();
    await expectSnapshot(await send(player, envelope(TILL)), 200);
    const before = Date.now();

    const later = await expectSnapshot(await getFarm(player, shifted), 200);
    expect(later.serverTime).toBeGreaterThanOrEqual(before + HOUR);
    expect(later.revision).toBe(1);
    expect(later.state.queue.actions).toEqual([]);
    expect(later.state.objects).toContainEqual(expect.objectContaining({ type: 'bed', ...FIELD }));

    const current = await expectSnapshot(await getFarm(player), 200);
    expect(current.serverTime).toBeLessThanOrEqual(Date.now());
    expect(current.state.queue.actions).toHaveLength(1);

    const command = await expectSnapshot(await send(player, envelope(BUY_GRAIN, 1), shifted), 200);
    expect(command.serverTime).toBeGreaterThanOrEqual(before + HOUR);
    expect(command.state.queue.actions).toEqual([]);
  });
});

describe('nieoczekiwane błędy', () => {
  let logs: string[] = [];
  beforeEach(() => {
    logs = [];
    for (const level of ['debug', 'info', 'log', 'warn', 'error'] as const) {
      vi.spyOn(console, level).mockImplementation((...args) => {
        logs.push(args.map((arg) => inspect(arg, { depth: 10 })).join(' '));
      });
    }
  });

  it('uszkodzony stan daje 500, szczegóły tylko w logu, a wiersz zostaje', async () => {
    const player = await register();
    await seedFarm(player, { schemaVersion: 3, coins: -1 });
    const before = await storedFarm(player);

    for (const request of [() => getFarm(player), () => send(player, envelope(BUY_GRAIN))]) {
      logs = [];
      await expectCode(await request(), 500, 'INTERNAL_ERROR');
      expect(logs.join('\n')).toContain('code=invalidState');
    }

    expect(await storedFarm(player)).toEqual(before);
  });

  it('błąd bazy daje 500, a log nie zawiera zapytania ani jego parametrów', async () => {
    const player = await register();
    const { id } = await seedFarm(player, createFarmState(Date.now()));
    const before = await storedFarm(player);
    const command = envelope(BUY_GRAIN);
    await db.execute(
      sql.raw(`
        create function fail_log() returns trigger language plpgsql
          as $$ begin raise exception 'awaria %', new.command_id using errcode = '23514'; end $$;
        create trigger fail_log before insert on command_log
          for each row when (new.farm_id = '${id}') execute function fail_log();
      `),
    );
    try {
      await expectCode(await send(player, command), 500, 'INTERNAL_ERROR');
    } finally {
      await db.execute(sql.raw('drop function fail_log() cascade'));
    }

    const output = logs.join('\n');
    expect(output).toContain('code=23514');
    for (const secret of ['params', 'insert into', 'buySeeds', command.commandId, id]) {
      expect(output).not.toContain(secret);
    }
    expect(await storedFarm(player)).toEqual(before);
  });
});
