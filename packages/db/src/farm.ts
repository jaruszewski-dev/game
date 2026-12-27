import {
  applyCommand,
  type Command,
  type CommandErrorCode,
  createFarmState,
  FARM_SCHEMA_VERSION,
  type FarmState,
  loadFarmState,
  type MarketFactors,
  OLDEST_KEPT_SCHEMA_VERSION,
  saleTotal,
  settleFarm,
} from '@osada/game-core';
import { and, eq, lt } from 'drizzle-orm';
import type { Db } from './client';
import { commandLog, farm } from './schema';

type Transaction = Parameters<Parameters<Db['transaction']>[0]>[0];

/** Zwraca czas w całkowitych milisekundach epoki. */
type Clock = () => number;

/** `state` jest rozliczony na `serverTime` (milisekundy epoki). */
export type FarmSnapshot = {
  farmId: string;
  state: FarmState;
  revision: number;
  serverTime: number;
};

/** Wynik sprzedaży: sprzedane sztuki i zarobione monety. */
export type Sale = { amount: number; coins: number };

type CommandRequest = {
  commandId: string;
  /** Farma, dla której gracz wydał komendę; bez niej liczy się tylko sesja. */
  farmId?: string | undefined;
  revision: number;
  command: Command;
};

type CommandOutcome = {
  error: null | 'FARM_CHANGED' | 'STALE_REVISION' | CommandErrorCode;
  snapshot: FarmSnapshot;
  /** `null` poza wykonaną sprzedażą. */
  sale: Sale | null;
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
  if (existing) {
    if (existing.schemaVersion >= OLDEST_KEPT_SCHEMA_VERSION) return existing;
    // Farma ze starej mapy: zakładamy ją od nowa. Warunek na wersję chroni nową farmę,
    // którą równoległe żądanie mogło już założyć po naszym odczycie.
    await db
      .delete(farm)
      .where(and(eq(farm.userId, userId), lt(farm.schemaVersion, OLDEST_KEPT_SCHEMA_VERSION)));
  }
  // Równoległe żądanie mogło właśnie założyć farmę; wtedy zostaje tamta.
  await db
    .insert(farm)
    .values({ userId, schemaVersion: FARM_SCHEMA_VERSION, state: createFarmState(clock()) })
    .onConflictDoNothing({ target: farm.userId });
  const created = await find();
  if (!created) throw new Error('Nie udało się założyć farmy');
  return created;
}

/** Zwraca farmę gracza; brakującą lub sprzed mapy 24×24 zakłada od nowa. Rozliczenia nie zapisuje. */
export async function readFarm(db: Db, userId: string, clock: Clock): Promise<FarmSnapshot> {
  const row = await getOrCreateFarm(db, userId, clock, { lock: false });
  const now = clock();
  return {
    farmId: row.id,
    state: settleFarm(loadFarmState(row.state), now),
    revision: row.revision,
    serverTime: now,
  };
}

/**
 * Wykonuje komendę najwyżej raz; stan i wpis w `command_log` zapisuje w jednej transakcji.
 * `factorsAt` podaje mnożniki rynku na daną chwilę i jest wołane tylko dla sprzedaży.
 */
export function runCommand(
  db: Db,
  userId: string,
  { commandId, farmId, revision, command }: CommandRequest,
  clock: Clock,
  factorsAt: (now: number) => MarketFactors,
): Promise<CommandOutcome> {
  return db.transaction(
    async (tx) => {
      const row = await getOrCreateFarm(tx, userId, clock, { lock: true });
      // Dopiero po uzyskaniu blokady: czekająca komenda nie może użyć starszego czasu.
      const now = clock();
      const state = loadFarmState(row.state);
      const unchanged = (
        error: CommandOutcome['error'],
        sale: Sale | null = null,
      ): CommandOutcome => ({
        error,
        snapshot: {
          farmId: row.id,
          state: settleFarm(state, now),
          revision: row.revision,
          serverTime: now,
        },
        sale,
      });

      // Najpierw: w innej karcie zalogowało się inne konto, a rewizje obu farm mogą być równe.
      if (farmId !== undefined && farmId !== row.id) return unchanged('FARM_CHANGED');

      // Przed rewizją: ponowione żądanie niesie starą. Osobne zapytanie po blokadzie widzi wpis
      // komendy, na którą czekaliśmy.
      const [repeated] = await tx
        .select({ sale: commandLog.result })
        .from(commandLog)
        .where(and(eq(commandLog.farmId, row.id), eq(commandLog.commandId, commandId)));
      if (repeated) return unchanged(null, command.type === 'sell' ? repeated.sale : null);
      if (revision !== row.revision) return unchanged('STALE_REVISION');

      const factors = command.type === 'sell' ? factorsAt(now) : undefined;
      const result = applyCommand(state, command, now, factors);
      if (!result.ok) return unchanged(result.error);

      // Dopiero po przyjęciu: `amount` nie ma górnej granicy, a zapłata liczy się po sztuce.
      const sale: Sale | null =
        command.type === 'sell' && factors
          ? {
              amount: command.amount,
              coins: saleTotal(state, command.cropId, command.amount, factors[command.cropId], now),
            }
          : null;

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
      await tx
        .insert(commandLog)
        .values({ farmId: row.id, commandId, payload: command, result: sale });
      return {
        error: null,
        snapshot: {
          farmId: row.id,
          state: result.state,
          revision: nextRevision,
          serverTime: now,
        },
        sale,
      };
    },
    { isolationLevel: 'read committed' },
  );
}
