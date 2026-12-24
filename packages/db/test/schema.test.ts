import { randomUUID } from 'node:crypto';
import { eq, sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { afterAll, describe, expect, it } from 'vitest';
import { commandLog, createDb, farm } from '../src/index';
import { insertFarm, migrationsFolder, testDatabaseUrl } from './database';

const UNIQUE_VIOLATION = { cause: { code: '23505' } };
const FOREIGN_KEY_VIOLATION = { cause: { code: '23503' } };

const db = createDb(testDatabaseUrl());

afterAll(async () => {
  await db.$client.end();
});

async function columnsOf(table: string) {
  const result = await db.execute<{ column_name: string }>(sql`
    select column_name from information_schema.columns
    where table_schema = 'public' and table_name = ${table}
  `);
  return result.rows.map((row) => row.column_name);
}

describe('migracje', () => {
  it('zakładają tabelę farm z kolumnami ze specki', async () => {
    expect(await columnsOf('farm')).toEqual(
      expect.arrayContaining(['user_id', 'revision', 'schema_version', 'state', 'updated_at']),
    );
  });

  it('zakładają tabelę command_log z kolumnami ze specki', async () => {
    expect(await columnsOf('command_log')).toEqual(
      expect.arrayContaining(['farm_id', 'command_id', 'payload', 'result', 'created_at']),
    );
  });

  it('uruchomione ponownie nie zmieniają danych', async () => {
    const created = await insertFarm(db);

    await migrate(db, { migrationsFolder });

    expect(await db.select().from(farm).where(eq(farm.id, created.id))).toEqual([created]);
  });
});

describe('farm', () => {
  it('nowa farma ma rewizję 0, id, datę i niezmieniony stan', async () => {
    const userId = randomUUID();
    const state = {
      unlocked: [{ x: -32, y: -1, width: 32, height: 32 }],
      objects: [{ id: 'a', position: { x: -5, y: 3 }, plantedAt: null }],
    };

    await insertFarm(db, { userId, schemaVersion: 3, state });

    expect(await db.select().from(farm).where(eq(farm.userId, userId))).toEqual([
      {
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        userId,
        revision: 0,
        schemaVersion: 3,
        state,
        updatedAt: expect.any(Date),
      },
    ]);
  });

  it('odrzuca drugą farmę tego samego użytkownika', async () => {
    const { userId } = await insertFarm(db);

    await expect(insertFarm(db, { userId })).rejects.toMatchObject(UNIQUE_VIOLATION);
  });
});

describe('command_log', () => {
  it('zapisuje komendę z niezmienioną treścią i datą', async () => {
    const { id: farmId } = await insertFarm(db);
    const commandId = randomUUID();
    const payload = { type: 'harvest', objectId: 'a', position: { x: -5, y: 3 } };

    await db.insert(commandLog).values({ farmId, commandId, payload });

    expect(await db.select().from(commandLog).where(eq(commandLog.farmId, farmId))).toEqual([
      { farmId, commandId, payload, result: null, createdAt: expect.any(Date) },
    ]);
  });

  it('odrzuca powtórzony commandId w tej samej farmie', async () => {
    const { id: farmId } = await insertFarm(db);
    const entry = { farmId, commandId: randomUUID(), payload: {} };
    await db.insert(commandLog).values(entry);

    await expect(db.insert(commandLog).values(entry)).rejects.toMatchObject(UNIQUE_VIOLATION);
  });

  it('przyjmuje ten sam commandId w innej farmie', async () => {
    const first = await insertFarm(db);
    const second = await insertFarm(db);
    const commandId = randomUUID();

    await db.insert(commandLog).values({ farmId: first.id, commandId, payload: {} });
    await db.insert(commandLog).values({ farmId: second.id, commandId, payload: {} });

    const entries = await db.select().from(commandLog).where(eq(commandLog.commandId, commandId));
    expect(entries.map((entry) => entry.farmId).sort()).toEqual([first.id, second.id].sort());
  });

  it('odrzuca wpis bez istniejącej farmy', async () => {
    const entry = { farmId: randomUUID(), commandId: randomUUID(), payload: {} };

    await expect(db.insert(commandLog).values(entry)).rejects.toMatchObject(FOREIGN_KEY_VIOLATION);
  });

  it('usunięcie farmy usuwa tylko jej wpisy', async () => {
    const removed = await insertFarm(db);
    const kept = await insertFarm(db);
    const commandId = randomUUID();
    await db.insert(commandLog).values([
      { farmId: removed.id, commandId, payload: {} },
      { farmId: kept.id, commandId, payload: {} },
    ]);

    await db.delete(farm).where(eq(farm.id, removed.id));

    const entries = await db.select().from(commandLog).where(eq(commandLog.commandId, commandId));
    expect(entries.map((entry) => entry.farmId)).toEqual([kept.id]);
  });
});
