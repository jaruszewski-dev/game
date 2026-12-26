import { describe, expect, it, vi } from 'vitest';
import {
  applyCommand,
  type Command,
  type CommandErrorCode,
  createFarmState,
  type FarmObject,
  type FarmState,
  loadFarmState,
  settleFarm,
} from './index';
import { type ActionDefinition, createRules } from './rules';

// Koszty i czasy z docs/specs/01-rozgrywka.md („Oczyszczanie”), XP z 04-ekonomia.md („Poziomy”).
const T0 = 1_800_000_000_000;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const at = (minutes: number): number => T0 + minutes * MINUTE;

const TALL_GRASS: FarmObject = { id: 1, type: 'obstacle', obstacleId: 'tallGrass', x: 3, y: 5 };
const BUSH: FarmObject = { id: 2, type: 'obstacle', obstacleId: 'bush', x: 5, y: 3 };
const DEAD_TREE: FarmObject = { id: 3, type: 'obstacle', obstacleId: 'deadTree', x: 0, y: 0 };
const SMALL_TREE: FarmObject = { id: 4, type: 'obstacle', obstacleId: 'smallTree', x: 23, y: 23 };
const LARGE_TREE: FarmObject = { id: 5, type: 'obstacle', obstacleId: 'largeTree', x: 3, y: 3 };
const OBJECTS = [TALL_GRASS, BUSH, DEAD_TREE, SMALL_TREE, LARGE_TREE];
const EMPTY_TILE = { x: 5, y: 5 };

type Tile = { x: number; y: number };

const clear = ({ x, y }: Tile): Command => ({ type: 'clear', x, y });
const cancel = (actionId: number): Command => ({ type: 'cancelAction', actionId });

const farm = (changes: Partial<FarmState> = {}): FarmState => ({
  ...createFarmState(T0),
  nextObjectId: 6,
  objects: OBJECTS,
  ...changes,
});

const withEnergy = (value: number): Partial<FarmState> => ({ energy: { value, regenFrom: T0 } });

const without = (...removed: FarmObject[]): FarmObject[] =>
  OBJECTS.filter((object) => !removed.includes(object));

/** Wykonuje komendy w chwili `now`; każdy wynik musi przejść zapis do JSON i odczyt. */
const run = (state: FarmState, now: number, ...commands: Command[]): FarmState =>
  commands.reduce((current, command) => {
    const result = applyCommand(current, command, now);
    if (!result.ok) throw new Error(`Nieoczekiwana odmowa: ${result.error}`);
    expect(loadFarmState(JSON.parse(JSON.stringify(result.state)))).toEqual(result.state);
    return result.state;
  }, state);

const expectRejection = (
  state: FarmState,
  tile: Tile,
  error: CommandErrorCode,
  now: number = T0,
): void => {
  expect(applyCommand(state, clear(tile), now)).toEqual({ ok: false, error });
};

describe('oczyszczanie: wszystkie przeszkody', () => {
  it.each([
    { name: 'wysoka trawa', obstacle: TALL_GRASS, energy: 1, durationMs: 120_000 },
    { name: 'krzaki', obstacle: BUSH, energy: 2, durationMs: 150_000 },
    { name: 'uschnięte drzewo', obstacle: DEAD_TREE, energy: 2, durationMs: 300_000 },
    { name: 'małe drzewo', obstacle: SMALL_TREE, energy: 4, durationMs: 600_000 },
    { name: 'duże drzewo', obstacle: LARGE_TREE, energy: 6, durationMs: 900_000 },
  ])('$name: energia $energy, czas $durationMs ms', ({ obstacle, energy, durationMs }) => {
    const queued = run(farm(), T0, clear(obstacle));
    expect(queued.energy).toEqual({ value: 20 - energy, regenFrom: T0 });
    expect(queued.objects).toEqual(OBJECTS);
    expect(queued.xp).toBe(0);

    const before = settleFarm(queued, T0 + durationMs - 1);
    expect(before.objects).toEqual(OBJECTS);
    expect(before.xp).toBe(0);
    expect(before.queue.actions).toHaveLength(1);

    const after = settleFarm(queued, T0 + durationMs);
    expect(after.objects).toEqual(without(obstacle));
    expect(after.xp).toBe(energy);
    expect(after.queue.actions).toEqual([]);
    expect(after.coins).toBe(50);
    expect(after.nextObjectId).toBe(6);
    expect(loadFarmState(after)).toEqual(after);
  });
});

describe('oczyszczanie: przebieg', () => {
  it('przeszkody z kolejki znikają po kolei, każda w swojej chwili', () => {
    const state = run(farm(), T0, clear(TALL_GRASS), clear(BUSH), clear(DEAD_TREE));
    expect(state.energy.value).toBe(15);

    const first = settleFarm(state, at(2));
    expect(first.objects).toEqual(without(TALL_GRASS));
    expect(first.xp).toBe(1);

    const second = settleFarm(state, at(4.5));
    expect(second.objects).toEqual(without(TALL_GRASS, BUSH));
    expect(second.xp).toBe(3);

    expect(settleFarm(state, at(9.5) - 1).objects).toEqual(without(TALL_GRASS, BUSH));
    const third = settleFarm(state, at(9.5));
    expect(third.objects).toEqual(without(TALL_GRASS, BUSH, DEAD_TREE));
    expect(third.xp).toBe(5);
  });

  it('dokładnie tyle energii, ile trzeba, wystarcza', () => {
    expect(run(farm(withEnergy(6)), T0, clear(LARGE_TREE)).energy.value).toBe(0);
  });

  it('XP to energia zapisana przy dodaniu, nawet gdy balans się potem zmienił', () => {
    const state = run(farm(), T0, clear(TALL_GRASS));
    const [action] = state.queue.actions;
    const older = { ...state, queue: { ...state.queue, actions: [{ ...action, energyCost: 9 }] } };
    expect(settleFarm(older, at(2)).xp).toBe(9);
  });

  it('awans przez oczyszczanie uzupełnia energię w chwili zakończenia', () => {
    const state = run(farm({ xp: 26, ...withEnergy(4) }), T0, clear(SMALL_TREE));
    expect(settleFarm(state, at(10) - 1).energy).toEqual({ value: 3, regenFrom: at(9) });

    const leveledUp = settleFarm(state, at(12));
    expect(leveledUp.xp).toBe(30);
    expect(leveledUp.energy).toEqual({ value: 20, regenFrom: at(10) });
  });

  it('bez awansu energia tylko się odnawia', () => {
    const state = run(farm({ xp: 25, ...withEnergy(4) }), T0, clear(SMALL_TREE));
    const settled = settleFarm(state, at(10));
    expect(settled.xp).toBe(29);
    expect(settled.energy).toEqual({ value: 3, regenFrom: at(9) });
  });

  it('działa na dokupionym terenie o ujemnych współrzędnych', () => {
    const bush: FarmObject = { ...BUSH, x: -1, y: -1 };
    const state = farm({
      objects: [bush, TALL_GRASS],
      unlockedAreas: [
        { x: 0, y: 0, width: 24, height: 24 },
        { x: -24, y: -24, width: 24, height: 24 },
      ],
    });
    expect(settleFarm(run(state, T0, clear(bush)), at(2.5)).objects).toEqual([TALL_GRASS]);
    // Pole między dwoma terenami nie należy do żadnego z nich.
    expectRejection(state, { x: -1, y: 0 }, 'tileLocked');
  });

  it('nie zmienia argumentów', () => {
    const state = run(farm(), T0, clear(TALL_GRASS));
    const before = JSON.parse(JSON.stringify(state));
    settleFarm(state, at(2));
    applyCommand(state, clear(BUSH), at(1));
    applyCommand(state, cancel(1), at(1));
    expect(state).toEqual(before);
  });
});

describe('oczyszczanie: anulowanie', () => {
  it('trwającego: przeszkoda zostaje, energia wraca, XP nie ma', () => {
    const queued = run(farm(withEnergy(10)), T0, clear(SMALL_TREE));
    expect(queued.energy.value).toBe(6);

    const cancelled = run(queued, at(1), cancel(1));
    expect(cancelled.energy.value).toBe(10);
    expect(cancelled.queue.actions).toEqual([]);

    const later = settleFarm(cancelled, T0 + DAY);
    expect(later.objects).toEqual(OBJECTS);
    expect(later.xp).toBe(0);
  });

  it('czekającego: znika tylko przeszkoda z trwającej czynności', () => {
    const queued = run(farm(withEnergy(10)), T0, clear(TALL_GRASS), clear(LARGE_TREE));
    expect(queued.energy.value).toBe(3);

    const cancelled = run(queued, at(1), cancel(2));
    expect(cancelled.energy.value).toBe(9);

    const later = settleFarm(cancelled, T0 + DAY);
    expect(later.objects).toEqual(without(TALL_GRASS));
    expect(later.xp).toBe(1);
  });

  it('po anulowaniu przeszkodę można oczyścić od nowa, licząc pełny czas', () => {
    const state = run(farm(), T0, clear(TALL_GRASS));
    const again = run(state, at(1), cancel(1), clear(TALL_GRASS));
    expect(settleFarm(again, at(3) - 1).objects).toEqual(OBJECTS);
    expect(settleFarm(again, at(3)).objects).toEqual(without(TALL_GRASS));
  });
});

describe('oczyszczanie: odmowy', () => {
  it.each([
    { name: 'wysoka trawa', obstacle: TALL_GRASS, energy: 0 },
    { name: 'krzaki', obstacle: BUSH, energy: 1 },
    { name: 'uschnięte drzewo', obstacle: DEAD_TREE, energy: 1 },
    { name: 'małe drzewo', obstacle: SMALL_TREE, energy: 3 },
    { name: 'duże drzewo', obstacle: LARGE_TREE, energy: 5 },
  ])('za mało energii: $name przy $energy', ({ obstacle, energy }) => {
    expectRejection(farm(withEnergy(energy)), obstacle, 'notEnoughEnergy');
  });

  it('pole bez przeszkody', () => {
    expectRejection(farm(), EMPTY_TILE, 'noObstacle');
  });

  it('pole już oczyszczone', () => {
    const state = run(farm(), T0, clear(TALL_GRASS));
    expectRejection(state, TALL_GRASS, 'tileBusy', at(2) - 1);
    expectRejection(state, TALL_GRASS, 'noObstacle', at(2));
  });

  it.each([
    { x: -1, y: 5 },
    { x: 24, y: 5 },
    { x: 5, y: -1 },
    { x: 5, y: 24 },
  ])('pole poza mapą ($x, $y)', (tile) => {
    expectRejection(farm(), tile, 'tileLocked');
  });

  it('pole poza odblokowanym terenem, liczonym od jego rogu', () => {
    const area = { x: 2, y: 2, width: 4, height: 4 };
    const state = farm({ objects: [TALL_GRASS], unlockedAreas: [area] });
    expectRejection(state, { x: 1, y: 2 }, 'tileLocked');
    expectRejection(state, { x: 2, y: 6 }, 'tileLocked');
    expectRejection(state, { x: 5, y: 5 }, 'noObstacle');
  });

  it('pole z trwającą lub czekającą czynnością', () => {
    const state = run(farm(), T0, clear(TALL_GRASS), clear(BUSH));
    expectRejection(state, TALL_GRASS, 'tileBusy');
    expectRejection(state, BUSH, 'tileBusy');
  });

  it('pełna kolejka', () => {
    const state = run(farm(), T0, clear(TALL_GRASS), clear(BUSH), clear(DEAD_TREE));
    expectRejection(state, LARGE_TREE, 'queueFull');
  });
});

describe('oczyszczanie: kolejność sprawdzania', () => {
  const full = farm({ queueLimit: 1, ...withEnergy(1) });

  it('queueFull przed tileBusy, tileLocked i noObstacle', () => {
    const state = run(full, T0, clear(TALL_GRASS));
    expectRejection(state, TALL_GRASS, 'queueFull');
    expectRejection(state, { x: 24, y: 0 }, 'queueFull');
    expectRejection(state, EMPTY_TILE, 'queueFull');
  });

  it('tileBusy, tileLocked i noObstacle przed notEnoughEnergy', () => {
    const state = run(farm(withEnergy(1)), T0, clear(TALL_GRASS));
    expect(state.energy.value).toBe(0);
    expectRejection(state, TALL_GRASS, 'tileBusy');
    expectRejection(state, { x: 24, y: 0 }, 'tileLocked');
    expectRejection(state, EMPTY_TILE, 'noObstacle');
  });
});

describe('zablokowane pole', () => {
  it('nowa farma: pola 0-23 są dostępne, a pierwsze za każdą krawędzią już nie', () => {
    const state = createFarmState(T0);
    const locked: string[] = [];
    for (let y = -1; y <= 24; y++) {
      for (let x = -1; x <= 24; x++) {
        const result = applyCommand(state, { type: 'till', x, y }, T0);
        if (!result.ok && result.error === 'tileLocked') locked.push(`${x},${y}`);
      }
    }
    const outside = Array.from({ length: 26 * 26 }, (_, i) => ({
      x: (i % 26) - 1,
      y: Math.floor(i / 26) - 1,
    })).filter(({ x, y }) => x === -1 || x === 24 || y === -1 || y === 24);
    expect(outside).toHaveLength(100);
    expect(locked).toEqual(outside.map(({ x, y }) => `${x},${y}`));
  });

  it('nowa farma: przeszkodę z rogu (23, 23) można oczyścić', () => {
    const state = createFarmState(T0);
    const settled = settleFarm(run(state, T0, clear({ x: 23, y: 23 })), T0 + DAY);
    expect(settled.objects).toHaveLength(state.objects.length - 1);
    expect(settled.objects).not.toContainEqual(expect.objectContaining({ x: 23, y: 23 }));
  });

  it('silnik odrzuca każdą czynność, zanim zapyta jej definicję', () => {
    const prepare = vi.fn<ActionDefinition['prepare']>((state) => ({
      ok: true,
      state,
      energyCost: 1,
      durationMs: MINUTE,
    }));
    const rules = createRules({
      actions: { probe: { prepare, finish: (state) => state } },
      instant: {},
    });
    const result = rules.applyCommand(farm(), { type: 'probe', x: 24, y: 0 }, T0);
    expect(result).toEqual({ ok: false, error: 'tileLocked' });
    expect(prepare).not.toHaveBeenCalled();
    expect(rules.applyCommand(farm(), { type: 'probe', x: 23, y: 0 }, T0).ok).toBe(true);
  });
});
