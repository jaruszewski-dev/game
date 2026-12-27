import { randomUUID } from 'node:crypto';
import {
  applyCommand,
  type Command,
  createFarmState,
  FARM_SCHEMA_VERSION,
  type FarmState,
  FarmStateError,
  type MarketFactors,
  settleFarm,
} from '@osada/game-core';
import { eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  commandLog,
  createDb,
  type Db,
  farm,
  readFarm,
  runCommand as runCommandWithMarket,
  user,
} from '../src/index';
import { insertFarm, insertUser, testDatabaseUrl } from './database';

// Koszty i czasy z docs/specs/01-rozgrywka.md, ceny z 04-ekonomia.md.
const T0 = 1_800_000_000_000;
const TILL_MS = 5 * 60 * 1000;
const LONG_AGO = new Date('2020-01-01T00:00:00Z');
/** Puste pola mapy startowej. */
const FIELD = { x: 4, y: 21 };
const OTHER_FIELD = { x: 5, y: 21 };

const BUY_GRAIN: Command = { type: 'buySeeds', cropId: 'grain' };
const TILL: Command = { type: 'till', ...FIELD };
const TILL_OTHER: Command = { type: 'till', ...OTHER_FIELD };

const db = createDb(testDatabaseUrl());

afterAll(async () => {
  await db.$client.end();
});

const at = (now: number) => () => now;

type FactorsAt = (now: number) => MarketFactors;

/** Mnożniki rynku potrzebuje tylko sprzedaż, więc inne komendy nie mogą o nie pytać. */
const noMarket: FactorsAt = () => {
  throw new Error('Tylko sprzedaż pyta o mnożniki rynku');
};

const runCommand = (
  target: Db,
  userId: string,
  body: ReturnType<typeof request>,
  clock: () => number,
  factorsAt: FactorsAt = noMarket,
) => runCommandWithMarket(target, userId, body, clock, factorsAt);

const request = (
  command: Command,
  revision = 0,
  commandId: string = randomUUID(),
): { commandId: string; farmId?: string; revision: number; command: Command } => ({
  commandId,
  revision,
  command,
});

const seedFarm = (changes: Partial<FarmState> = {}, revision = 0) =>
  insertFarm(db, {
    state: { ...createFarmState(T0), ...changes },
    revision,
    updatedAt: LONG_AGO,
  });

async function rowOf(userId: string) {
  const rows = await db.select().from(farm).where(eq(farm.userId, userId));
  expect(rows).toHaveLength(1);
  return rows[0] as (typeof rows)[number];
}

const logOf = (farmId: string) => db.select().from(commandLog).where(eq(commandLog.farmId, farmId));

/** Stan po komendzie, która ma się udać. */
function after(state: FarmState, command: Command, now: number): FarmState {
  const result = applyCommand(state, command, now);
  if (!result.ok) throw new Error(`Nieoczekiwana odmowa: ${result.error}`);
  return result.state;
}

/** Otwarta transakcja na osobnym połączeniu; trzyma blokady do `commit`. */
async function openTransaction() {
  const client = await db.$client.connect();
  await client.query('begin');
  const { rows } = await client.query<{ pid: number }>('select pg_backend_pid() as pid');
  const pid = rows[0]?.pid;
  let open = true;
  const finish = async (statement: 'commit' | 'rollback') => {
    if (!open) return;
    open = false;
    await client.query(statement);
    client.release();
  };
  return {
    client,
    commit: () => finish('commit'),
    /** Do `finally`: po `commit` nic nie robi. */
    dispose: () => finish('rollback'),
    /** Czeka, aż na tę transakcję (także pośrednio) zaczeka podana liczba połączeń. */
    waitForBlocked: (count: number) =>
      vi.waitFor(
        async () => {
          const result = await db.execute<{ blocked: number }>(sql`
            with recursive blocked(pid) as (
              select pid from pg_stat_activity where ${pid}::int = any(pg_blocking_pids(pid))
              union
              select waiting.pid from pg_stat_activity waiting
              join blocked on blocked.pid = any(pg_blocking_pids(waiting.pid))
            )
            select count(*)::int as blocked from blocked
          `);
          expect(result.rows[0]?.blocked).toBe(count);
        },
        { timeout: 3000, interval: 20 },
      ),
  };
}

async function lockFarm(farmId: string) {
  const transaction = await openTransaction();
  await transaction.client.query('select 1 from farm where id = $1 for update', [farmId]);
  return transaction;
}

describe('readFarm', () => {
  it('pierwszy odczyt zakłada farmę startową z rewizją 0', async () => {
    const { id: userId } = await insertUser(db);

    const snapshot = await readFarm(db, userId, at(T0));

    const { id: farmId } = await rowOf(userId);
    expect(snapshot).toEqual({ farmId, state: createFarmState(T0), revision: 0, serverTime: T0 });
    expect(await rowOf(userId)).toMatchObject({
      revision: 0,
      schemaVersion: 4,
      state: createFarmState(T0),
    });
  });

  it('kolejny odczyt nie zakłada farmy od nowa', async () => {
    const { userId } = await seedFarm({ coins: 7 }, 4);

    expect(await readFarm(db, userId, at(T0))).toMatchObject({ state: { coins: 7 }, revision: 4 });
  });

  it('równoczesne pierwsze odczyty dają jedną farmę i ten sam stan', async () => {
    const { id: userId } = await insertUser(db);

    const snapshots = await Promise.all(
      Array.from({ length: 8 }, () => readFarm(db, userId, at(T0))),
    );

    const { id: farmId } = await rowOf(userId);
    for (const snapshot of snapshots) {
      expect(snapshot).toEqual({ farmId, state: createFarmState(T0), revision: 0, serverTime: T0 });
    }
  });

  it('gdy farmę zakłada właśnie inne żądanie, zwraca tamtą', async () => {
    const { id: userId } = await insertUser(db);
    const other = await openTransaction();
    try {
      await other.client.query(
        'insert into farm (user_id, schema_version, state) values ($1, $2, $3)',
        [userId, FARM_SCHEMA_VERSION, JSON.stringify({ ...createFarmState(T0), coins: 7 })],
      );
      const reading = readFarm(db, userId, at(T0));
      await other.waitForBlocked(1);
      await other.commit();

      expect(await reading).toMatchObject({ state: { coins: 7 }, revision: 0 });
    } finally {
      await other.dispose();
    }
    await rowOf(userId);
  });

  it('rozlicza zakończone czynności bez zmiany wiersza', async () => {
    const { id, userId } = await seedFarm(after(createFarmState(T0), TILL, T0), 3);
    const before = await rowOf(userId);
    const now = T0 + TILL_MS;

    const { state, revision, serverTime } = await readFarm(db, userId, at(now));

    expect({ revision, serverTime }).toEqual({ revision: 3, serverTime: now });
    expect(state.queue.actions).toEqual([]);
    expect(state.objects).toContainEqual(
      expect.objectContaining({ type: 'bed', ...FIELD, crop: null }),
    );
    expect(state.energy.value).toBe(20);
    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toEqual([]);
  });
});

describe('runCommand: przyjęta komenda', () => {
  it('zapisuje stan, podbija rewizję o 1 i loguje samą komendę', async () => {
    const { id, userId } = await seedFarm({}, 5);
    const command = request(TILL, 5);
    const expected = after(createFarmState(T0), TILL, T0 + 1000);

    const result = await runCommand(db, userId, command, at(T0 + 1000));

    expect(result).toEqual({
      error: null,
      snapshot: { farmId: id, state: expected, revision: 6, serverTime: T0 + 1000 },
      sale: null,
    });
    const row = await rowOf(userId);
    expect(row).toMatchObject({ id, revision: 6, schemaVersion: 4, state: expected });
    expect(row.updatedAt.getTime()).toBeGreaterThan(LONG_AGO.getTime());
    expect(await logOf(id)).toEqual([
      {
        farmId: id,
        commandId: command.commandId,
        payload: TILL,
        result: null,
        createdAt: expect.any(Date),
      },
    ]);
  });

  it('działa jako pierwsze żądanie gracza', async () => {
    const { id: userId } = await insertUser(db);

    const { error, snapshot } = await runCommand(db, userId, request(BUY_GRAIN), at(T0));

    expect(error).toBeNull();
    expect(snapshot).toMatchObject({ revision: 1, state: { coins: 35 } });
    expect(await rowOf(userId)).toMatchObject({ revision: 1, state: snapshot.state });
  });

  it('wystarcza jej jedno połączenie z bazą', async () => {
    const { userId } = await seedFarm();
    const single = createDb(testDatabaseUrl());
    single.$client.options.max = 1;

    const { error } = await runCommand(single, userId, request(BUY_GRAIN), at(T0));

    expect(error).toBeNull();
    await single.$client.end();
  });
});

describe('runCommand: odmowa', () => {
  it.each([4, 6])('rewizja %i zamiast 5: zwraca bieżący stan i nic nie zapisuje', async (sent) => {
    const { id, userId } = await seedFarm(after(createFarmState(T0), TILL, T0), 5);
    const before = await rowOf(userId);
    const now = T0 + TILL_MS;

    const result = await runCommand(db, userId, request(BUY_GRAIN, sent), at(now));

    expect(result).toEqual({
      error: 'STALE_REVISION',
      snapshot: await readFarm(db, userId, at(now)),
      sale: null,
    });
    expect(result.snapshot).toMatchObject({ revision: 5, state: { queue: { actions: [] } } });
    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toEqual([]);
  });

  it('odmowa z zasad gry: zwraca rozliczony stan i nic nie zapisuje', async () => {
    const { id, userId } = await seedFarm(
      { ...after(createFarmState(T0), TILL, T0), coins: 14 },
      5,
    );
    const before = await rowOf(userId);
    const now = T0 + TILL_MS;

    const result = await runCommand(db, userId, request(BUY_GRAIN, 5), at(now));

    expect(result).toEqual({
      error: 'notEnoughCoins',
      snapshot: await readFarm(db, userId, at(now)),
      sale: null,
    });
    expect(result.snapshot.state.queue.actions).toEqual([]);
    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toEqual([]);
  });

  it('ponowiona odrzucona komenda jest oceniana od nowa', async () => {
    const { userId } = await seedFarm({ energy: { value: 0, regenFrom: T0 } });
    const command = request(TILL);

    expect((await runCommand(db, userId, command, at(T0))).error).toBe('notEnoughEnergy');
    // Punkt energii odnawia się co 3 minuty.
    const retried = await runCommand(db, userId, command, at(T0 + 3 * 60 * 1000));

    expect(retried).toMatchObject({ error: null, snapshot: { revision: 1 } });
  });
});

describe('runCommand: ekwipunek', () => {
  const EVEN: MarketFactors = { grain: 20_000, potato: 20_000, carrot: 20_000, tomato: 20_000 };
  const NONE = { grain: 0, potato: 0, carrot: 0, tomato: 0 };
  const RIPE_BED = {
    id: 1,
    type: 'bed' as const,
    ...FIELD,
    crop: { cropId: 'grain' as const, grownAt: T0 },
  };
  const EMPTY_BED = { id: 2, type: 'bed' as const, ...OTHER_FIELD, crop: null };
  const HARVEST: Command = { type: 'harvest', ...FIELD };

  it.each([
    { name: 'zakup', command: BUY_GRAIN },
    { name: 'zbiór', command: HARVEST },
  ])('$name bez miejsca: odmowa, a monety, plon i wiersz bez zmian', async ({ command }) => {
    const { id, userId } = await seedFarm(
      { objects: [RIPE_BED], inventory: { seeds: { ...NONE, grain: 150 }, products: NONE } },
      5,
    );
    const before = await rowOf(userId);

    const result = await runCommand(db, userId, request(command, 5), at(T0));

    expect(result).toMatchObject({ error: 'inventoryFull', sale: null });
    expect(result.snapshot).toMatchObject({
      revision: 5,
      state: { coins: 50, objects: [RIPE_BED], queue: { actions: [] } },
    });
    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toEqual([]);
  });

  it('farma ponad limitem: wczytuje się w całości, sieje i sprzedaje, ale nie dokłada', async () => {
    const inventory = {
      seeds: { grain: 31, potato: 2, carrot: 3, tomato: 4 },
      products: { grain: 5, potato: 6, carrot: 7, tomato: 8 },
    };
    const { userId } = await seedFarm({ objects: [RIPE_BED, EMPTY_BED], inventory });

    expect((await readFarm(db, userId, at(T0))).state.inventory).toEqual(inventory);
    for (const command of [BUY_GRAIN, HARVEST]) {
      const { error } = await runCommand(db, userId, request(command), at(T0));
      expect(error).toBe('inventoryFull');
    }
    const sow: Command = { type: 'sow', ...OTHER_FIELD, cropId: 'grain' };
    const sell: Command = { type: 'sell', cropId: 'tomato', amount: 8 };
    expect((await runCommand(db, userId, request(sow, 0), at(T0))).error).toBeNull();
    const sold = await runCommand(db, userId, request(sell, 1), at(T0), () => EVEN);

    expect(sold).toMatchObject({ error: null, sale: { amount: 8 } });
    expect(await rowOf(userId)).toMatchObject({
      revision: 2,
      state: {
        inventory: {
          seeds: { ...inventory.seeds, grain: 30 },
          products: { ...inventory.products, tomato: 0 },
        },
      },
    });
  });
});

describe('runCommand: powtórzony commandId', () => {
  it('ze starą rewizją nie działa drugi raz i zwraca bieżący stan', async () => {
    const { id, userId } = await seedFarm();
    const first = request(BUY_GRAIN, 0);
    await runCommand(db, userId, first, at(T0));
    await runCommand(db, userId, request(TILL, 1), at(T0));
    const before = await rowOf(userId);
    const now = T0 + TILL_MS;

    const replay = await runCommand(db, userId, first, at(now));

    expect(replay).toEqual({
      error: null,
      snapshot: await readFarm(db, userId, at(now)),
      sale: null,
    });
    expect(replay.snapshot).toMatchObject({
      revision: 2,
      serverTime: now,
      state: { coins: 35, queue: { actions: [] } },
    });
    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toHaveLength(2);
  });

  it('z inną treścią to nadal powtórka', async () => {
    const { id, userId } = await seedFarm();
    const first = request(BUY_GRAIN, 0);
    await runCommand(db, userId, first, at(T0));

    const replay = await runCommand(db, userId, { ...first, revision: 1, command: TILL }, at(T0));

    expect(replay).toMatchObject({
      error: null,
      snapshot: { revision: 1, state: { queue: { actions: [] } } },
    });
    expect((await logOf(id)).map(({ payload }) => payload)).toEqual([BUY_GRAIN]);
  });

  it('na innej farmie działa niezależnie', async () => {
    const first = await seedFarm();
    const second = await seedFarm();
    const command = request(BUY_GRAIN);

    for (const { userId } of [first, second]) {
      const { error, snapshot } = await runCommand(db, userId, command, at(T0));
      expect(error).toBeNull();
      expect(snapshot).toMatchObject({ revision: 1, state: { coins: 35 } });
    }
    expect(await logOf(first.id)).toHaveLength(1);
    expect(await logOf(second.id)).toHaveLength(1);
  });
});

describe('runCommand: farma innego konta', () => {
  it.each([
    ['tą samą rewizją', 0],
    ['inną rewizją', 5],
  ])('z %s: nic nie wykonuje i zwraca farmę z sesji', async (_name, revision) => {
    const other = await seedFarm({}, revision);
    const { id, userId } = await seedFarm({ coins: 40 });
    const before = await rowOf(userId);

    const result = await runCommand(
      db,
      userId,
      { ...request(BUY_GRAIN, revision), farmId: other.id },
      at(T0),
    );

    expect(result).toEqual({
      error: 'FARM_CHANGED',
      snapshot: await readFarm(db, userId, at(T0)),
      sale: null,
    });
    expect(result.snapshot).toMatchObject({ farmId: id, revision: 0, state: { coins: 40 } });
    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toEqual([]);
    expect(await logOf(other.id)).toEqual([]);
  });

  it('jest ważniejsza niż powtórzony commandId', async () => {
    const other = await seedFarm();
    const { id, userId } = await seedFarm();
    const command = request(BUY_GRAIN);
    await runCommand(db, userId, command, at(T0));

    const replay = await runCommand(db, userId, { ...command, farmId: other.id }, at(T0));

    expect(replay.error).toBe('FARM_CHANGED');
    expect(await logOf(id)).toHaveLength(1);
  });

  it('z własnym farmId komenda i jej powtórka działają jak zwykle', async () => {
    const { id, userId } = await seedFarm();
    const command = { ...request(BUY_GRAIN), farmId: id };

    for (let attempt = 0; attempt < 2; attempt++) {
      expect(await runCommand(db, userId, command, at(T0))).toMatchObject({
        error: null,
        snapshot: { farmId: id, revision: 1, state: { coins: 35 } },
      });
    }
    expect(await logOf(id)).toHaveLength(1);
  });
});

describe('runCommand: równoległe komendy', () => {
  /** Obie komendy czekają na zajęty wiersz farmy, więc na pewno się nakładają. */
  async function runOverlapping(
    seeded: { id: string; userId: string },
    ...commands: ReturnType<typeof request>[]
  ) {
    const lock = await lockFarm(seeded.id);
    try {
      const running = Promise.all(
        commands.map((command) => runCommand(db, seeded.userId, command, at(T0))),
      );
      await lock.waitForBlocked(commands.length);
      await lock.commit();
      return await running;
    } finally {
      await lock.dispose();
    }
  }

  it('z tą samą rewizją: jedna przechodzi, druga dostaje stan po pierwszej', async () => {
    const seeded = await seedFarm();

    const results = await runOverlapping(seeded, request(TILL), request(TILL_OTHER));

    expect(results.map(({ error }) => error).sort()).toEqual(['STALE_REVISION', null].sort());
    const row = await rowOf(seeded.userId);
    expect(row.revision).toBe(1);
    for (const { snapshot } of results) {
      expect(snapshot).toEqual({ farmId: row.id, state: row.state, revision: 1, serverTime: T0 });
    }
    expect((row.state as FarmState).queue.actions).toHaveLength(1);
    expect(await logOf(seeded.id)).toHaveLength(1);
  });

  it('z tym samym commandId: jeden skutek i dwie takie same odpowiedzi', async () => {
    const seeded = await seedFarm();
    const command = request(BUY_GRAIN);

    const [first, second] = await runOverlapping(seeded, command, command);

    expect(first).toMatchObject({ error: null, snapshot: { revision: 1, state: { coins: 35 } } });
    expect(second).toEqual(first);
    expect(await rowOf(seeded.userId)).toMatchObject({ revision: 1, state: { coins: 35 } });
    expect(await logOf(seeded.id)).toHaveLength(1);
  });

  it('czas jest odczytany dopiero po doczekaniu się na farmę', async () => {
    const { id, userId } = await seedFarm();
    let now = T0;
    const lock = await lockFarm(id);
    try {
      const running = runCommand(db, userId, request(TILL), () => now);
      await lock.waitForBlocked(1);
      now = T0 + 5000;
      await lock.commit();

      const { error, snapshot } = await running;
      expect(error).toBeNull();
      expect(snapshot.serverTime).toBe(T0 + 5000);
      expect(snapshot.state.queue.startedAt).toBe(T0 + 5000);
    } finally {
      await lock.dispose();
    }
  });
});

describe('runCommand: błąd zapisu', () => {
  it.each([
    { table: 'command_log', event: 'insert', column: 'farm_id' },
    { table: 'farm', event: 'update', column: 'id' },
  ])('nieudany zapis do $table cofa całą komendę', async ({ table, event, column }) => {
    const { id, userId } = await seedFarm();
    const before = await rowOf(userId);
    const command = request(BUY_GRAIN);
    const name = `fail_${table}`;
    await db.execute(
      sql.raw(`
        create function ${name}() returns trigger language plpgsql
          as $$ begin raise exception 'awaria testowa'; end $$;
        create trigger ${name} before ${event} on ${table}
          for each row when (new.${column} = '${id}') execute function ${name}();
      `),
    );
    try {
      await expect(runCommand(db, userId, command, at(T0))).rejects.toThrow();
    } finally {
      await db.execute(sql.raw(`drop function ${name}() cascade`));
    }

    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toEqual([]);
    // Ponowienie po awarii działa jak pierwsza próba.
    expect(await runCommand(db, userId, command, at(T0))).toMatchObject({
      error: null,
      snapshot: { revision: 1, state: { coins: 35 } },
    });
  });
});

describe('runCommand: sprzedaż', () => {
  const HOUR = 60 * 60 * 1000;
  // Mnożnik 1 to 20 000: zboże po 20, godzinę później po 30.
  const EVEN: MarketFactors = { grain: 20_000, potato: 20_000, carrot: 20_000, tomato: 20_000 };
  const HIGH: MarketFactors = { ...EVEN, grain: 30_000 };
  const factorsAt: FactorsAt = (now) => (now < T0 + HOUR ? EVEN : HIGH);
  const sellGrain = (amount: number): Command => ({ type: 'sell', cropId: 'grain', amount });
  const withGrain = (grain: number): Partial<FarmState> => {
    const { inventory } = createFarmState(T0);
    return { inventory: { ...inventory, products: { ...inventory.products, grain } } };
  };

  it('zapisuje stan i wynik oraz zwraca sztuki i monety', async () => {
    const { id, userId } = await seedFarm(withGrain(7), 5);
    const command = request(sellGrain(5), 5);

    const result = await runCommand(db, userId, command, at(T0), factorsAt);

    // Przykład ze specki: 20 + 19 + 18 + 17 + 16.
    const sale = { amount: 5, coins: 90 };
    expect(result).toMatchObject({
      error: null,
      snapshot: {
        revision: 6,
        serverTime: T0,
        state: {
          coins: 140,
          inventory: { products: { grain: 2 } },
          saturation: { grain: { units: 5, recoverFrom: T0 } },
        },
      },
    });
    expect(result.sale).toEqual(sale);
    expect(await rowOf(userId)).toMatchObject({ revision: 6, state: result.snapshot.state });
    expect(await logOf(id)).toEqual([
      {
        farmId: id,
        commandId: command.commandId,
        payload: command.command,
        result: sale,
        createdAt: expect.any(Date),
      },
    ]);
  });

  it('monety uwzględniają nasycenie odzyskane do chwili sprzedaży', async () => {
    const { userId } = await seedFarm({
      ...withGrain(2),
      saturation: { ...createFarmState(T0).saturation, grain: { units: 5, recoverFrom: T0 } },
    });

    const now = T0 + 20 * 60 * 1000;
    const { sale, snapshot } = await runCommand(
      db,
      userId,
      request(sellGrain(2)),
      at(now),
      factorsAt,
    );

    // Po 20 minutach zostają 3 sztuki: 17 + 16.
    expect(sale).toEqual({ amount: 2, coins: 33 });
    expect(snapshot.state.coins).toBe(83);
  });

  it('powtórzona w następnej godzinie zwraca zapisany wynik i nie sprzedaje drugi raz', async () => {
    const { id, userId } = await seedFarm(withGrain(7));
    const command = request(sellGrain(3));
    const first = await runCommand(db, userId, command, at(T0), factorsAt);
    expect(first.sale).toEqual({ amount: 3, coins: 57 });
    const before = await rowOf(userId);
    const now = T0 + HOUR;

    const replay = await runCommand(db, userId, command, at(now), factorsAt);

    expect(replay).toEqual({
      error: null,
      snapshot: await readFarm(db, userId, at(now)),
      sale: { amount: 3, coins: 57 },
    });
    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toHaveLength(1);
  });

  it('commandId innej wykonanej komendy nie udaje sprzedaży', async () => {
    const { userId } = await seedFarm(withGrain(7));
    const first = request(BUY_GRAIN);
    await runCommand(db, userId, first, at(T0));

    const replay = await runCommand(
      db,
      userId,
      { ...first, command: sellGrain(1) },
      at(T0),
      factorsAt,
    );

    expect(replay).toMatchObject({
      error: null,
      sale: null,
      snapshot: { state: { coins: 35, inventory: { products: { grain: 7 } } } },
    });
  });

  it('czekając na farmę przez zmianę godziny, sprzedaje po nowej cenie', async () => {
    const { id, userId } = await seedFarm(withGrain(2));
    const asked: number[] = [];
    let now = T0 + HOUR - 1;
    const lock = await lockFarm(id);
    try {
      const running = runCommand(
        db,
        userId,
        request(sellGrain(2)),
        () => now,
        (time) => {
          asked.push(time);
          return factorsAt(time);
        },
      );
      await lock.waitForBlocked(1);
      now = T0 + HOUR;
      await lock.commit();

      const { sale, snapshot } = await running;
      // 30 + 29
      expect(sale).toEqual({ amount: 2, coins: 59 });
      expect(snapshot).toMatchObject({ serverTime: T0 + HOUR, state: { coins: 109 } });
      expect(new Set(asked)).toEqual(new Set([T0 + HOUR]));
    } finally {
      await lock.dispose();
    }
  });

  it.each([
    { name: 'za mało plonów', amount: 3, revision: 5, error: 'notEnoughProducts' },
    // Zapłaty nie wolno liczyć przed odmową: `amount` nie ma górnej granicy.
    { name: 'sto milionów sztuk', amount: 100_000_000, revision: 5, error: 'notEnoughProducts' },
    { name: 'stara rewizja', amount: 1, revision: 4, error: 'STALE_REVISION' },
  ])('odmowa, $name: brak wyniku i zapisu', async ({ amount, revision, error }) => {
    const { id, userId } = await seedFarm(withGrain(2), 5);
    const before = await rowOf(userId);
    const state = before.state as FarmState;

    const result = await runCommand(
      db,
      userId,
      request(sellGrain(amount), revision),
      at(T0),
      factorsAt,
    );

    expect(result).toEqual({
      error,
      snapshot: { farmId: id, state: settleFarm(state, T0), revision: 5, serverTime: T0 },
      sale: null,
    });
    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toEqual([]);
  });

  it('ponowiona po odmowie i zmianie godziny sprzedaje po nowej cenie', async () => {
    const { userId } = await seedFarm(withGrain(2));
    const command = request(sellGrain(2), 1);
    expect((await runCommand(db, userId, command, at(T0), factorsAt)).error).toBe('STALE_REVISION');

    const { sale } = await runCommand(
      db,
      userId,
      { ...command, revision: 0 },
      at(T0 + HOUR),
      factorsAt,
    );

    expect(sale).toEqual({ amount: 2, coins: 59 });
  });
});

describe('farma zapisana na mapie 32x32', () => {
  const NOW = T0 + 1000;
  const FRESH = createFarmState(NOW);
  const APPEARANCE = { body: 'b', hair: 'long' };

  /** Zapis sprzed mapy 24x24, przepisany dosłownie: nie zależy od bieżącego `createFarmState`. */
  const STORED_V1 = {
    schemaVersion: 1,
    coins: 137,
    xp: 84,
    queueLimit: 3,
    energy: { value: 11, regenFrom: T0 },
    unlockedAreas: [{ x: 0, y: 0, width: 32, height: 32 }],
    nextObjectId: 40,
    objects: [
      { id: 3, type: 'obstacle', obstacleId: 'tallGrass', x: 3, y: 5 },
      { id: 39, type: 'bed', x: 7, y: 24, crop: { cropId: 'carrot', grownAt: T0 } },
    ],
    inventory: {
      seeds: { grain: 1, potato: 2, carrot: 3, tomato: 4 },
      products: { grain: 5, potato: 6, carrot: 7, tomato: 8 },
    },
    queue: {
      startedAt: T0,
      nextActionId: 9,
      actions: [
        { id: 8, energyCost: 1, durationMs: 300_000, command: { type: 'till', x: 8, y: 24 } },
      ],
    },
  };
  const STORED_V2 = {
    ...STORED_V1,
    schemaVersion: 2,
    saturation: {
      grain: { units: 3, recoverFrom: T0 },
      potato: { units: 0, recoverFrom: T0 },
      carrot: { units: 0, recoverFrom: T0 },
      tomato: { units: 0, recoverFrom: T0 },
    },
  };
  const OLD_FARMS = [
    { version: 1, stored: STORED_V1 },
    { version: 2, stored: STORED_V2 },
  ];

  /** Stara farma z rewizją 3 i jedną wykonaną komendą, na koncie z postacią. */
  async function seedOldFarm(stored: { schemaVersion: number } = STORED_V2) {
    const { id: userId } = await insertUser(db, { locale: 'en', appearance: APPEARANCE });
    const { id: oldId } = await insertFarm(db, {
      userId,
      state: stored,
      schemaVersion: stored.schemaVersion,
      revision: 3,
      updatedAt: LONG_AGO,
    });
    const executed = { ...request(BUY_GRAIN, 2), farmId: oldId };
    await db
      .insert(commandLog)
      .values({ farmId: oldId, commandId: executed.commandId, payload: BUY_GRAIN });
    return { userId, oldId, executed };
  }

  const accountOf = (userId: string) => db.select().from(user).where(eq(user.id, userId));

  /** Pod tym graczem jest jedna, świeżo założona farma, a po starej nie ma śladu. */
  async function expectStartedAnew(userId: string, oldId: string) {
    const row = await rowOf(userId);
    expect(row.id).not.toBe(oldId);
    expect(row).toMatchObject({ revision: 0, schemaVersion: 4, state: FRESH });
    expect(row.updatedAt.getTime()).toBeGreaterThan(LONG_AGO.getTime());
    expect(await logOf(row.id)).toEqual([]);
    expect(await logOf(oldId)).toEqual([]);
    return row;
  }

  describe.each(OLD_FARMS)('w wersji $version', ({ stored }) => {
    it('odczyt zakłada nową farmę 24x24, a konto i postać zostają', async () => {
      const { userId, oldId } = await seedOldFarm(stored);
      const account = await accountOf(userId);
      expect(account).toMatchObject([{ locale: 'en', appearance: APPEARANCE }]);

      const snapshot = await readFarm(db, userId, at(NOW));

      const { id: farmId } = await expectStartedAnew(userId, oldId);
      expect(snapshot).toEqual({ farmId, state: FRESH, revision: 0, serverTime: NOW });
      expect(snapshot.state).toMatchObject({
        coins: 50,
        xp: 0,
        energy: { value: 20 },
        unlockedAreas: [{ x: 0, y: 0, width: 24, height: 24 }],
        queue: { actions: [] },
      });
      expect(await accountOf(userId)).toEqual(account);
    });

    it('komenda ze starej farmy się nie wykonuje, ale farma już jest nowa', async () => {
      const { userId, oldId } = await seedOldFarm(stored);
      const account = await accountOf(userId);

      const result = await runCommand(
        db,
        userId,
        { ...request(BUY_GRAIN, 3), farmId: oldId },
        at(NOW),
      );

      const { id: farmId } = await expectStartedAnew(userId, oldId);
      expect(result).toEqual({
        error: 'FARM_CHANGED',
        snapshot: { farmId, state: FRESH, revision: 0, serverTime: NOW },
        sale: null,
      });
      expect(await accountOf(userId)).toEqual(account);
    });
  });

  it('zakłada od nowa także uszkodzony stary zapis', async () => {
    const { userId, oldId } = await seedOldFarm({ schemaVersion: 1 });

    await readFarm(db, userId, at(NOW));

    await expectStartedAnew(userId, oldId);
  });

  it('dzieje się raz: kolejne żądania zachowują nową farmę i jej postęp', async () => {
    const { userId } = await seedOldFarm();
    const { farmId } = await readFarm(db, userId, at(NOW));

    const bought = await runCommand(db, userId, { ...request(BUY_GRAIN), farmId }, at(NOW));
    expect(bought).toMatchObject({ error: null, snapshot: { farmId, revision: 1 } });
    const progress = await rowOf(userId);

    for (let attempt = 0; attempt < 2; attempt++) {
      expect(await readFarm(db, userId, at(NOW))).toMatchObject({
        farmId,
        revision: 1,
        state: { coins: 35 },
      });
    }
    expect(await rowOf(userId)).toEqual(progress);
    expect(await logOf(farmId)).toHaveLength(1);
  });

  it('komenda bez farmId też trafia już na nową farmę', async () => {
    const { userId, oldId } = await seedOldFarm();

    const { error, snapshot } = await runCommand(db, userId, request(TILL, 3), at(NOW));

    const { id: farmId } = await expectStartedAnew(userId, oldId);
    expect(error).toBe('STALE_REVISION');
    expect(snapshot).toEqual({ farmId, state: FRESH, revision: 0, serverTime: NOW });
  });

  it('komenda ze starej farmy nie działa także przy zgodnej rewizji', async () => {
    const { userId, oldId } = await seedOldFarm();
    await readFarm(db, userId, at(NOW));

    // Nowa farma ma rewizję 0, a pole (4, 21) jest na niej puste: tylko farmId broni przed błędem.
    const stale = { ...request(TILL, 0), farmId: oldId };
    for (let attempt = 0; attempt < 2; attempt++) {
      expect((await runCommand(db, userId, stale, at(NOW))).error).toBe('FARM_CHANGED');
    }

    await expectStartedAnew(userId, oldId);
  });

  it('ponowienie komendy wykonanej na starej farmie nie działa na nowej', async () => {
    const { userId, oldId, executed } = await seedOldFarm();

    for (const revision of [2, 0]) {
      const result = await runCommand(db, userId, { ...executed, revision }, at(NOW));
      expect(result).toMatchObject({ error: 'FARM_CHANGED', sale: null });
    }

    await expectStartedAnew(userId, oldId);
  });

  it('nie rusza starej farmy innego gracza', async () => {
    const mine = await seedOldFarm();
    const other = await seedOldFarm();
    const before = await rowOf(other.userId);

    await readFarm(db, mine.userId, at(NOW));
    await runCommand(db, mine.userId, request(BUY_GRAIN), at(NOW));

    expect(await rowOf(other.userId)).toEqual(before);
    expect(await logOf(other.oldId)).toHaveLength(1);
  });

  describe('równoczesne żądania', () => {
    /** Wszystkie żądania widzą starą farmę i czekają na jej wiersz, więc na pewno się nakładają. */
    async function overlapping<T>(oldId: string, start: () => Promise<T>[]): Promise<T[]> {
      const lock = await lockFarm(oldId);
      try {
        const running = start();
        const done = Promise.all(running);
        await lock.waitForBlocked(running.length);
        await lock.commit();
        return await done;
      } finally {
        await lock.dispose();
      }
    }

    it('same odczyty: jedna nowa farma i ten sam stan dla wszystkich', async () => {
      const { userId, oldId } = await seedOldFarm();

      const snapshots = await overlapping(oldId, () =>
        Array.from({ length: 6 }, () => readFarm(db, userId, at(NOW))),
      );

      const { id: farmId } = await expectStartedAnew(userId, oldId);
      for (const snapshot of snapshots) {
        expect(snapshot).toEqual({ farmId, state: FRESH, revision: 0, serverTime: NOW });
      }
    });

    it('odczyty i komendy ze starej farmy: jedna nowa farma, żadna komenda nie działa', async () => {
      const { userId, oldId, executed } = await seedOldFarm();
      const command = () =>
        runCommand(db, userId, { ...request(BUY_GRAIN, 0), farmId: oldId }, at(NOW));
      const read = async () => ({
        error: 'odczyt',
        snapshot: await readFarm(db, userId, at(NOW)),
      });

      const results = await overlapping<{ error: string | null; snapshot: { farmId: string } }>(
        oldId,
        () => [read(), command(), read(), command(), runCommand(db, userId, executed, at(NOW))],
      );

      const { id: farmId } = await expectStartedAnew(userId, oldId);
      expect(results.map(({ error }) => error)).toEqual([
        'odczyt',
        'FARM_CHANGED',
        'odczyt',
        'FARM_CHANGED',
        'FARM_CHANGED',
      ]);
      expect(new Set(results.map(({ snapshot }) => snapshot.farmId))).toEqual(new Set([farmId]));
    });

    it('spóźniony odczyt nie kasuje nowej farmy z postępem gracza', async () => {
      const { userId, oldId } = await seedOldFarm();
      const slow = createDb(testDatabaseUrl());
      const pool = slow.$client;
      const query = pool.query.bind(pool) as (...args: unknown[]) => Promise<unknown>;
      let played: Awaited<ReturnType<typeof runCommand>> | undefined;
      // Zaraz po tym, jak spóźniony odczyt zobaczy starą farmę, inna karta zakłada nową i gra.
      pool.query = (async (...args: unknown[]) => {
        const result = await query(...args);
        if (!played) {
          const { farmId } = await readFarm(db, userId, at(NOW));
          played = await runCommand(db, userId, { ...request(BUY_GRAIN), farmId }, at(NOW));
        }
        return result;
      }) as unknown as typeof pool.query;

      try {
        const late = await readFarm(slow, userId, at(NOW));

        expect(played?.error).toBeNull();
        expect(played?.snapshot.farmId).not.toBe(oldId);
        expect(late).toEqual(played?.snapshot);
        expect(late).toMatchObject({ revision: 1, state: { coins: 35 } });
      } finally {
        await pool.end();
      }
      const row = await rowOf(userId);
      expect(row).toMatchObject({ id: played?.snapshot.farmId, revision: 1 });
      expect(await logOf(row.id)).toHaveLength(1);
    });
  });
});

describe('farma zapisana, zanim na mapie stanęły domek i pickup', () => {
  const START = T0 - 60_000;
  const GRASS = { id: 5, type: 'obstacle', obstacleId: 'tallGrass', x: 3, y: 5 };
  const TILLING = {
    id: 8,
    energyCost: 1,
    durationMs: TILL_MS,
    command: { type: 'till', x: 8, y: 20 },
  };

  /** Zapis wersji 3, przepisany dosłownie: nie zależy od bieżącego `createFarmState`. */
  const STORED_V3 = {
    schemaVersion: 3,
    coins: 137,
    xp: 84,
    queueLimit: 3,
    energy: { value: 11, regenFrom: T0 },
    unlockedAreas: [{ x: 0, y: 0, width: 24, height: 24 }],
    nextObjectId: 40,
    objects: [
      GRASS,
      { id: 6, type: 'obstacle', obstacleId: 'tallGrass', x: 1, y: 17 },
      { id: 39, type: 'bed', x: 1, y: 20, crop: null },
    ],
    // Pięć slotów: tyle, ile wolno mieć, żeby zakup do istniejącego stosu się udał.
    inventory: {
      seeds: { grain: 1, potato: 2, carrot: 3, tomato: 0 },
      products: { grain: 5, potato: 6, carrot: 0, tomato: 0 },
    },
    saturation: {
      grain: { units: 3, recoverFrom: T0 },
      potato: { units: 0, recoverFrom: T0 },
      carrot: { units: 0, recoverFrom: T0 },
      tomato: { units: 0, recoverFrom: T0 },
    },
    queue: {
      startedAt: START,
      nextActionId: 9,
      actions: [
        {
          id: 7,
          energyCost: 1,
          durationMs: 30_000,
          command: { type: 'sow', x: 1, y: 20, cropId: 'carrot' },
        },
        TILLING,
      ],
    },
  };
  /** Bez obiektów i siania na zajętych polach; energia i nasiono wróciły. */
  const MOVED = {
    ...STORED_V3,
    schemaVersion: 4,
    energy: { value: 12, regenFrom: T0 },
    objects: [GRASS],
    inventory: { ...STORED_V3.inventory, seeds: { grain: 1, potato: 2, carrot: 4, tomato: 0 } },
    queue: { ...STORED_V3.queue, actions: [TILLING] },
  };

  async function seedV3() {
    const seeded = await insertFarm(db, {
      state: STORED_V3,
      schemaVersion: 3,
      revision: 5,
      updatedAt: LONG_AGO,
    });
    await db
      .insert(commandLog)
      .values({ farmId: seeded.id, commandId: randomUUID(), payload: BUY_GRAIN });
    return seeded;
  }

  it('odczyt zachowuje farmę i jej rewizję, a wiersza nie zmienia', async () => {
    const { id, userId } = await seedV3();
    const before = await rowOf(userId);

    for (const now of [T0, T0 + 1000, T0 + 2000]) {
      expect(await readFarm(db, userId, at(now))).toEqual({
        farmId: id,
        state: MOVED,
        revision: 5,
        serverTime: now,
      });
    }

    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toHaveLength(1);
  });

  it('kolejne odczyty nie zaczynają trwającej czynności od nowa', async () => {
    const { userId } = await seedV3();
    const finishesAt = START + TILL_MS;

    const during = await readFarm(db, userId, at(finishesAt - 1));
    const done = await readFarm(db, userId, at(finishesAt));

    expect(during.state.queue).toEqual(MOVED.queue);
    expect(done.state.queue.actions).toEqual([]);
    expect(done.state.objects).toContainEqual({ id: 40, type: 'bed', x: 8, y: 20, crop: null });
  });

  it('następna komenda zapisuje farmę w wersji 4 pod tym samym id', async () => {
    const { id, userId } = await seedV3();

    const { error, snapshot } = await runCommand(
      db,
      userId,
      { ...request(BUY_GRAIN, 5), farmId: id },
      at(T0),
    );

    const expected = {
      ...MOVED,
      coins: 122,
      inventory: { ...MOVED.inventory, seeds: { ...MOVED.inventory.seeds, grain: 2 } },
    };
    expect(error).toBeNull();
    expect(snapshot).toEqual({ farmId: id, state: expected, revision: 6, serverTime: T0 });
    expect(await rowOf(userId)).toMatchObject({
      id,
      revision: 6,
      schemaVersion: 4,
      state: expected,
    });
    expect(await logOf(id)).toHaveLength(2);
    // Zwrot nie powtarza się po zapisie.
    expect((await readFarm(db, userId, at(T0))).state).toEqual(expected);
  });

  it.each<{ error: string; command: Command }>([
    { error: 'tileBuiltOver', command: { type: 'till', x: 1, y: 20 } },
    { error: 'actionNotFound', command: { type: 'cancelAction', actionId: 7 } },
  ])('odmowa $error niczego nie zapisuje', async ({ error, command }) => {
    const { id, userId } = await seedV3();
    const before = await rowOf(userId);

    const result = await runCommand(db, userId, request(command, 5), at(T0));

    expect(result).toEqual({
      error,
      snapshot: { farmId: id, state: MOVED, revision: 5, serverTime: T0 },
      sale: null,
    });
    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toHaveLength(1);
  });
});

describe('farma w bieżącej wersji', () => {
  it.each<{ name: string; changes: Partial<FarmState> }>([
    { name: 'nowa', changes: {} },
    { name: 'z postępem', changes: { coins: 0, xp: 300, objects: [] } },
    {
      name: 'z dokupionym terenem',
      changes: {
        unlockedAreas: [
          { x: 0, y: 0, width: 24, height: 24 },
          { x: 24, y: 0, width: 8, height: 32 },
        ],
      },
    },
  ])('$name: odczyty i odmowy nigdy nie zakładają jej od nowa', async ({ changes }) => {
    const { id, userId } = await insertFarm(db, {
      state: { ...createFarmState(T0), ...changes },
      schemaVersion: 4,
      revision: 5,
      updatedAt: LONG_AGO,
    });
    await db.insert(commandLog).values({ farmId: id, commandId: randomUUID(), payload: BUY_GRAIN });
    const before = await rowOf(userId);

    await Promise.all(Array.from({ length: 4 }, () => readFarm(db, userId, at(T0))));
    const { error, snapshot } = await runCommand(db, userId, request(BUY_GRAIN, 4), at(T0));

    expect(error).toBe('STALE_REVISION');
    expect(snapshot).toMatchObject({ farmId: id, revision: 5, state: changes });
    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toHaveLength(1);
  });
});

describe('nieczytelny stan', () => {
  it.each([
    { name: 'uszkodzony', state: { schemaVersion: 4, coins: -1 }, code: 'invalidState' },
    {
      name: 'uszkodzony w wersji 3',
      state: { schemaVersion: 3, coins: -1 },
      code: 'invalidState',
    },
    {
      name: 'z wersji 3 bez kolejki',
      state: { ...createFarmState(T0), schemaVersion: 3, queue: null },
      code: 'invalidState',
    },
    {
      name: 'z nowszej wersji',
      state: { ...createFarmState(T0), schemaVersion: 999 },
      code: 'unknownSchemaVersion',
    },
  ])('$name: odczyt i komenda zgłaszają błąd i nie ruszają wiersza', async ({ state, code }) => {
    const { id, userId } = await insertFarm(db, { state, schemaVersion: state.schemaVersion });
    const before = await rowOf(userId);

    for (const attempt of [
      () => readFarm(db, userId, at(T0)),
      () => runCommand(db, userId, request(BUY_GRAIN), at(T0)),
    ]) {
      const error = await attempt().catch((reason: unknown) => reason);
      expect(error).toBeInstanceOf(FarmStateError);
      expect(error).toMatchObject({ code });
    }

    expect(await rowOf(userId)).toEqual(before);
    expect(await logOf(id)).toEqual([]);
  });
});
