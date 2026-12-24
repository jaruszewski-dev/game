import {
  applyCommand,
  type Command,
  type CommandErrorCode,
  createFarmState,
  FARM_SCHEMA_VERSION,
  type FarmState,
  loadFarmState,
  settleFarm,
} from '@osada/game-core';
import { and, eq } from 'drizzle-orm';
import type { Db } from './client';
import { commandLog, farm } from './schema';

type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Zwraca czas w całkowitych milisekundach epoki. */
type Clock = () => number;

/** `state` jest rozliczony na `serverTime` (milisekundy epoki). */
export type FarmSnapshot = { state: FarmState; revision: number; serverTime: number };

type CommandRequest = { commandId: string; revision: number; command: Command };

type CommandOutcome = {
  error: null | 'STALE_REVISION' | CommandErrorCode;
  snapshot: FarmSnapshot;
};

async function getOrCreateFarm(
  db: Db | Transaction,
  userId: string,
  clock: Clock,
  { lock }: { lock: boolean },
) {
  const find = async () => {
    const query = db.select().from(farm).where(eq(farm.userId, userId));
    const [row] = await (lock ? query.for('update') : query);
    return row;
  };

  const existing = await find();
  if (existing) return existing;
  // Równoległe żądanie mogło właśnie założyć farmę; wtedy zostaje tamta.
  await db
    .insert(farm)
    .values({ userId, schemaVersion: FARM_SCHEMA_VERSION, state: createFarmState(clock()) })
    .onConflictDoNothing({ target: farm.userId });
  const created = await find();
  if (!created) throw new Error('Nie udało się założyć farmy');
  return created;
}

/** Zwraca farmę gracza, a przy pierwszym odczycie ją zakłada. Rozliczenia nie zapisuje. */
export async function readFarm(db: Db, userId: string, clock: Clock): Promise<FarmSnapshot> {
  const row = await getOrCreateFarm(db, userId, clock, { lock: false });
  const now = clock();
  return {
    state: settleFarm(loadFarmState(row.state), now),
    revision: row.revision,
    serverTime: now,
  };
}

/** Wykonuje komendę najwyżej raz; stan i wpis w `command_log` zapisuje w jednej transakcji. */
export function runCommand(
  db: Db,
  userId: string,
  { commandId, revision, command }: CommandRequest,
  clock: Clock,
): Promise<CommandOutcome> {
  return db.transaction(
    async (tx) => {
      const row = await getOrCreateFarm(tx, userId, clock, { lock: true });
      // Dopiero po uzyskaniu blokady: czekająca komenda nie może użyć starszego czasu.
      const now = clock();
      const state = loadFarmState(row.state);
      const unchanged = (error: CommandOutcome['error']): CommandOutcome => ({
        error,
        snapshot: { state: settleFarm(state, now), revision: row.revision, serverTime: now },
      });

      // Przed rewizją: ponowione żądanie niesie starą. Osobne zapytanie po blokadzie widzi wpis
      // komendy, na którą czekaliśmy.
      const [repeated] = await tx
        .select({ commandId: commandLog.commandId })
        .from(commandLog)
        .where(and(eq(commandLog.farmId, row.id), eq(commandLog.commandId, commandId)));
      if (repeated) return unchanged(null);
      if (revision !== row.revision) return unchanged('STALE_REVISION');

      const result = applyCommand(state, command, now);
      if (!result.ok) return unchanged(result.error);

      const nextRevision = row.revision + 1;
      await tx
        .update(farm)
        .set({
          state: result.state,
          schemaVersion: result.state.schemaVersion,
          revision: nextRevision,
          updatedAt: new Date(),
        })
        .where(eq(farm.id, row.id));
      await tx.insert(commandLog).values({ farmId: row.id, commandId, payload: command });
      return {
        error: null,
        snapshot: { state: result.state, revision: nextRevision, serverTime: now },
      };
    },
    { isolationLevel: 'read committed' },
  );
}
