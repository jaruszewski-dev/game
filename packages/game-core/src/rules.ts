import { buildingAt } from '@osada/game-data';
import { clear } from './clearing';
import type { CancelActionCommand, Command, CommandResult, Rejection } from './commands';
import { refundEnergy, settleEnergy, spendEnergy } from './energy';
import { buySeeds, harvest, sow, till } from './farming';
import type { MarketFactors } from './market';
import { sell } from './selling';
import {
  type FarmState,
  isUnlocked,
  type QueuedAction,
  type TileCommand,
  tileCommandSchema,
} from './state';

export type AnyCommand = { type: string; [field: string]: unknown };

// Metody zamiast pól z funkcjami: luźniejsze sprawdzanie parametrów pozwala rejestrować
// definicje konkretnych komend bez rzutowania.

/** Czynność robotnika: trwa w czasie i zajmuje miejsce w kolejce. */
export type ActionDefinition<C extends TileCommand = TileCommand> = {
  /** Sprawdza komendę na stanie rozliczonym do `now`; zwrócony stan zawiera skutki dodania. */
  prepare(
    state: FarmState,
    command: C,
    now: number,
  ): { ok: true; state: FarmState; energyCost: number; durationMs: number } | Rejection;
  /**
   * Skutki zakończenia w chwili `finishedAt`. Energia w `state` nie jest rozliczona
   * do `finishedAt`, więc nie wolno jej tu odczytywać.
   */
  finish(state: FarmState, action: QueuedAction<C>, finishedAt: number): FarmState;
  /** Cofa skutki `prepare` przy anulowaniu; energię zwraca silnik. */
  undo?(state: FarmState, action: QueuedAction<C>): FarmState;
};

/** Komenda natychmiastowa: działa od razu, z pominięciem kolejki. */
export type InstantDefinition<C extends AnyCommand = AnyCommand> = {
  /** `market` podaje serwer albo klient na podstawie danych z serwera; potrzebuje go sprzedaż. */
  apply(state: FarmState, command: C, now: number, market?: MarketFactors): CommandResult;
};

const reject = (error: Rejection['error']): Rejection => ({ ok: false, error });

export const createRules = (definitions: {
  actions: Partial<Record<string, ActionDefinition>>;
  instant: Partial<Record<string, InstantDefinition>>;
}) => {
  const actionDefinition = (type: string): ActionDefinition => {
    const definition = definitions.actions[type];
    if (!definition) throw new Error(`Niezarejestrowany typ: ${type}`);
    return definition;
  };

  /** Kończy czynności, których czas minął do `now`, każdą w jej własnej chwili zakończenia. */
  const settleFarm = (state: FarmState, now: number): FarmState => {
    let settled = state;
    for (const action of state.queue.actions) {
      const finishedAt = settled.queue.startedAt + action.durationMs;
      if (finishedAt > now) break;
      const queue = {
        ...settled.queue,
        startedAt: finishedAt,
        actions: settled.queue.actions.slice(1),
      };
      settled = actionDefinition(action.command.type).finish(
        { ...settled, queue },
        action,
        finishedAt,
      );
    }
    // Jedno rozliczenie wystarcza: awans nadpisuje energię od chwili zakończenia czynności.
    return { ...settled, energy: settleEnergy(settled.energy, now) };
  };

  const enqueue = (state: FarmState, command: TileCommand, now: number): CommandResult => {
    const { actions } = state.queue;
    if (actions.length >= state.queueLimit) return reject('queueFull');
    if (actions.some((action) => action.command.x === command.x && action.command.y === command.y))
      return reject('tileBusy');
    if (!isUnlocked(state.unlockedAreas, command)) return reject('tileLocked');
    if (buildingAt(command)) return reject('tileBuiltOver');

    const prepared = actionDefinition(command.type).prepare(state, command, now);
    if (!prepared.ok) return prepared;
    const { energyCost, durationMs } = prepared;
    const energy = spendEnergy(prepared.state.energy, energyCost, now);
    if (!energy) return reject('notEnoughEnergy');

    const { startedAt, nextActionId } = state.queue;
    return {
      ok: true,
      state: {
        ...prepared.state,
        energy,
        queue: {
          startedAt: actions.length === 0 ? now : startedAt,
          nextActionId: nextActionId + 1,
          actions: [...actions, { id: nextActionId, energyCost, durationMs, command }],
        },
      },
    };
  };

  const cancelAction: InstantDefinition<CancelActionCommand> = {
    apply(state, { actionId }, now) {
      const { queue } = state;
      const index = queue.actions.findIndex(({ id }) => id === actionId);
      const action = queue.actions[index];
      if (!action) return reject('actionNotFound');

      const remaining: FarmState = {
        ...state,
        queue: {
          ...queue,
          startedAt: index === 0 ? now : queue.startedAt,
          actions: queue.actions.filter(({ id }) => id !== actionId),
        },
      };
      const undone = actionDefinition(action.command.type).undo?.(remaining, action) ?? remaining;
      return {
        ok: true,
        state: { ...undone, energy: refundEnergy(undone.energy, action.energyCost, now) },
      };
    },
  };

  const instant: Partial<Record<string, InstantDefinition>> = {
    ...definitions.instant,
    cancelAction,
  };

  /** Rozlicza stan do `now` i wykonuje komendę; przy odmowie wywołujący zostaje przy starym stanie. */
  const applyCommand = (
    state: FarmState,
    command: AnyCommand,
    now: number,
    market?: MarketFactors,
  ): CommandResult => {
    const settled = settleFarm(state, now);
    const definition = instant[command.type];
    return definition
      ? definition.apply(settled, command, now, market)
      : enqueue(settled, tileCommandSchema.parse(command), now);
  };

  return { settleFarm, applyCommand };
};

/** Terminy czynności wynikają z początku trwającej, więc nie są zapisywane w stanie. */
export const queueSchedule = ({
  queue,
}: FarmState): { id: number; startsAt: number; finishesAt: number }[] => {
  let startsAt = queue.startedAt;
  return queue.actions.map(({ id, durationMs }) => {
    const entry = { id, startsAt, finishesAt: startsAt + durationMs };
    startsAt = entry.finishesAt;
    return entry;
  });
};

const shippedRules = createRules({
  actions: { clear, till, sow, harvest },
  instant: { buySeeds, sell },
});

export const settleFarm: (state: FarmState, now: number) => FarmState = shippedRules.settleFarm;

/** `sell` wymaga `market` z godziny `now`; bez niego rzuca. */
export const applyCommand: (
  state: FarmState,
  command: Command,
  now: number,
  market?: MarketFactors,
) => CommandResult = shippedRules.applyCommand;
