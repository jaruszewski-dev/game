import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import {
  account,
  commandLog,
  createDb,
  farm,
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
