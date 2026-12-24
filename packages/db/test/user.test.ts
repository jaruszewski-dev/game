import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it, vi } from 'vitest';
import {
  account,
  commandLog,
  createDb,
  createUserAppearance,
  farm,
  readUserAppearance,
  session,
  setUserLocale,
  user,
  verification,
} from '../src/index';
import { insertFarm, insertUser, testDatabaseUrl } from './database';

const UNIQUE_VIOLATION = { cause: { code: '23505' } };
const FOREIGN_KEY_VIOLATION = { cause: { code: '23503' } };
const NOT_NULL_VIOLATION = { cause: { code: '23502' } };

const db = createDb(testDatabaseUrl());

afterAll(async () => {
  await db.$client.end();
});

const inAnHour = () => new Date(Date.now() + 60 * 60 * 1000);

async function insertSession(userId: string) {
  const id = randomUUID();
  await db.insert(session).values({
    id,
    token: randomUUID(),
    userId,
    expiresAt: inAnHour(),
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return id;
}

async function insertAccount(userId: string) {
  const id = randomUUID();
  await db.insert(account).values({
    id,
    accountId: userId,
    providerId: 'credential',
    userId,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return id;
}

describe('user', () => {
  it('bez podanego języka dostaje en', async () => {
    expect((await insertUser(db)).locale).toBe('en');
  });

  it('nie przyjmuje pustego języka', async () => {
    const { id } = await insertUser(db);

    await expect(
      db.execute(sql`update "user" set locale = null where id = ${id}`),
    ).rejects.toMatchObject(NOT_NULL_VIOLATION);
  });

  it('odrzuca drugie konto z tym samym adresem', async () => {
    const { email } = await insertUser(db);

    await expect(insertUser(db, { email })).rejects.toMatchObject(UNIQUE_VIOLATION);
  });
});

describe('setUserLocale', () => {
  it('zmienia język tylko wskazanego użytkownika', async () => {
    const changed = await insertUser(db);
    const other = await insertUser(db);

    await setUserLocale(db, changed.id, 'pl');

    const localeOf = async (id: string) =>
      (await db.select().from(user).where(eq(user.id, id)))[0]?.locale;
    expect(await localeOf(changed.id)).toBe('pl');
    expect(await localeOf(other.id)).toBe('en');
  });
});

describe('wygląd postaci', () => {
  const appearance = { gender: 'female', hairstyle: 'bun', hairColor: '#a1b2c3' };
  const another = { gender: 'male', hairstyle: 'curly', hairColor: '#102030' };

  async function countLockWaits() {
    const { rows } = await db.execute<{ waits: number }>(sql`
      select count(*)::int as waits from pg_stat_activity
      where datname = current_database() and wait_event_type = 'Lock'
    `);
    return rows[0]?.waits ?? 0;
  }

  it('nowe konto nie ma wyglądu', async () => {
    const { id } = await insertUser(db);

    expect(await readUserAppearance(db, id)).toBeNull();
  });

  it('zapisuje wygląd tylko wskazanego użytkownika', async () => {
    const changed = await insertUser(db);
    const other = await insertUser(db);

    expect(await createUserAppearance(db, changed.id, appearance)).toBe(true);

    expect(await readUserAppearance(db, changed.id)).toEqual(appearance);
    expect(await db.select().from(user).where(eq(user.id, other.id))).toEqual([other]);
  });

  it('drugi zapis nic nie zmienia', async () => {
    const { id } = await insertUser(db);
    await createUserAppearance(db, id, appearance);

    expect(await createUserAppearance(db, id, another)).toBe(false);

    expect(await readUserAppearance(db, id)).toEqual(appearance);
  });

  it('z równoczesnych zapisów udaje się dokładnie jeden i to on zostaje', async () => {
    const { id } = await insertUser(db);
    const candidates = [0, 1, 2].map((index) => ({ ...appearance, index }));

    // Blokada wiersza zatrzymuje wszystkie zapisy naraz; sama równoległość nie wykrywa wyścigu.
    let results: Promise<boolean[]> = Promise.resolve([]);
    await db.transaction(async (tx) => {
      await tx.select().from(user).where(eq(user.id, id)).for('update');
      results = Promise.all(candidates.map((candidate) => createUserAppearance(db, id, candidate)));
      await vi.waitUntil(async () => (await countLockWaits()) >= candidates.length);
    });

    const created = await results;
    expect(created.filter(Boolean)).toHaveLength(1);
    expect(await readUserAppearance(db, id)).toEqual(candidates[created.indexOf(true)]);
  });

  it('nie zapisuje niczego dla nieistniejącego użytkownika', async () => {
    expect(await createUserAppearance(db, randomUUID(), appearance)).toBe(false);
  });
});

describe('powiązania z użytkownikiem', () => {
  it('odrzuca farmę, sesję i konto bez istniejącego użytkownika', async () => {
    const userId = randomUUID();

    await expect(
      db.insert(farm).values({ userId, schemaVersion: 1, state: {} }),
    ).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
    await expect(insertSession(userId)).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
    await expect(insertAccount(userId)).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
  });

  it('usunięcie użytkownika usuwa tylko jego sesje, konta, farmę i komendy', async () => {
    const removed = await insertFarm(db);
    const kept = await insertFarm(db);
    for (const { id: farmId, userId } of [removed, kept]) {
      await insertSession(userId);
      await insertAccount(userId);
      await db.insert(commandLog).values({ farmId, commandId: randomUUID(), payload: {} });
    }

    await db.delete(user).where(eq(user.id, removed.userId));

    const countsFor = async ({ id: farmId, userId }: typeof removed) => ({
      sessions: await db.$count(session, eq(session.userId, userId)),
      accounts: await db.$count(account, eq(account.userId, userId)),
      farms: await db.$count(farm, eq(farm.userId, userId)),
      commands: await db.$count(commandLog, eq(commandLog.farmId, farmId)),
    });
    expect(await countsFor(removed)).toEqual({ sessions: 0, accounts: 0, farms: 0, commands: 0 });
    expect(await countsFor(kept)).toEqual({ sessions: 1, accounts: 1, farms: 1, commands: 1 });
  });
});

describe('verification', () => {
  it('istnieje i jest pusta, bo adresów nie weryfikujemy', async () => {
    expect(await db.$count(verification)).toBe(0);
  });
});
