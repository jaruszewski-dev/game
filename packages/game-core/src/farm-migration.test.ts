import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  type FarmObject,
  type FarmState,
  FarmStateError,
  loadFarmState,
  type QueuedAction,
  settleFarm,
} from './index';

// Zasada z docs/specs/01-rozgrywka.md, sekcja „Domek gracza i pickup”: obiekty z zajętych pól
// znikają, a zaplanowane tam czynności są anulowane ze zwrotem energii (najwyżej do maksimum).
const NOW = 1_800_000_000_000;
const MINUTE = 60_000;

type Tile = { x: number; y: number };
type StoredV3 = Omit<FarmState, 'schemaVersion'> & { schemaVersion: 3 };

const isTaken = ({ x, y }: Tile) =>
  (x >= 0 && x <= 2 && y >= 15 && y <= 17) || (x >= 0 && x <= 1 && y >= 19 && y <= 21);
const tilesOf = (x: number, y: number, width: number, height: number): Tile[] =>
  Array.from({ length: width * height }, (_, index) => ({
    x: x + (index % width),
    y: y + Math.floor(index / width),
  }));
const TAKEN_TILES = tilesOf(0, 0, 24, 24).filter(isTaken);

const bush = (id: number, tile: Tile): FarmObject => ({
  id,
  type: 'obstacle',
  obstacleId: 'bush',
  ...tile,
});
const bed = (id: number, tile: Tile, grownAt?: number): FarmObject => ({
  id,
  type: 'bed',
  ...tile,
  crop: grownAt === undefined ? null : { cropId: 'potato', grownAt },
});

/** Zapis wersji 3, przepisany dosłownie: nie zależy od bieżącego `createFarmState`. */
const storedV3 = (changes: Partial<StoredV3> = {}): StoredV3 => ({
  schemaVersion: 3,
  coins: 137,
  xp: 84,
  queueLimit: 3,
  energy: { value: 11, regenFrom: NOW - 5 },
  unlockedAreas: [{ x: 0, y: 0, width: 24, height: 24 }],
  nextObjectId: 40,
  objects: [bush(3, { x: 3, y: 5 }), bed(39, { x: 7, y: 20 }, NOW + 77)],
  inventory: {
    seeds: { grain: 1, potato: 2, carrot: 3, tomato: 4 },
    products: { grain: 5, potato: 6, carrot: 7, tomato: 8 },
  },
  saturation: {
    grain: { units: 3, recoverFrom: NOW },
    potato: { units: 0, recoverFrom: NOW - 1 },
    carrot: { units: 10, recoverFrom: NOW },
    tomato: { units: 0, recoverFrom: NOW },
  },
  queue: { startedAt: NOW - 10, nextActionId: 9, actions: [] },
  ...changes,
});

const TAKEN = { x: 2, y: 17 };
const OTHER_TAKEN = { x: 1, y: 21 };
const FREE = { x: 2, y: 18 };
const OTHER_FREE = { x: 3, y: 17 };

const action = (
  id: number,
  { x, y }: Tile,
  type: 'clear' | 'till' | 'harvest' = 'till',
  energyCost = 1,
): QueuedAction => ({ id, energyCost, durationMs: 5 * MINUTE, command: { type, x, y } });
const sowing = (id: number, { x, y }: Tile, cropId: string): QueuedAction => ({
  id,
  energyCost: 1,
  durationMs: MINUTE / 2,
  command: { type: 'sow', x, y, cropId },
});
const queueOf = (...actions: QueuedAction[]): FarmState['queue'] => ({
  startedAt: NOW - 10,
  nextActionId: 9,
  actions,
});

/** Odczyt z bazy: świeża kopia z JSON. */
const load = (stored: unknown) => loadFarmState(JSON.parse(JSON.stringify(stored)));

const loadErrorCode = (stored: unknown): string => {
  try {
    loadFarmState(stored);
  } catch (error) {
    expect(error).toBeInstanceOf(FarmStateError);
    return (error as FarmStateError).code;
  }
  return 'brak błędu';
};

const deepFreeze = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

afterEach(() => {
  vi.useRealTimers();
});

describe('farma z wersji 3: co zostaje', () => {
  it('bez niczego na zajętych polach zmienia się tylko numer wersji', () => {
    const stored = storedV3({
      queue: queueOf(action(6, FREE), sowing(7, { x: 7, y: 20 }, 'grain'), action(8, OTHER_FREE)),
    });
    expect(load(stored)).toEqual({ ...stored, schemaVersion: 4 });
  });

  it('z zajętych pól znika wszystko, a z reszty mapy nic', () => {
    // Obiekt na każdym polu, także na dokupionym terenie za zachodnią granicą.
    const tiles = [...tilesOf(-3, 0, 3, 24), ...tilesOf(0, 0, 24, 24)];
    const stored = storedV3({
      unlockedAreas: [
        { x: 0, y: 0, width: 24, height: 24 },
        { x: -3, y: 0, width: 3, height: 24 },
      ],
      nextObjectId: 1000,
      objects: tiles.map((tile, index) =>
        index % 2 === 0 ? bush(index + 1, tile) : bed(index + 1, tile, NOW + index),
      ),
    });

    const state = load(stored);

    expect(TAKEN_TILES).toHaveLength(15);
    expect(state.objects).toHaveLength(tiles.length - 15);
    expect(state).toEqual({
      ...stored,
      schemaVersion: 4,
      objects: stored.objects.filter((object) => !isTaken(object)),
    });
  });

  it('znikają przeszkoda, pusta grządka i grządka z rośliną, bez zwrotu i nagrody', () => {
    const stored = storedV3({
      objects: [
        bush(1, { x: 1, y: 17 }),
        bush(2, OTHER_FREE),
        bed(3, { x: 0, y: 19 }),
        bed(4, { x: 1, y: 20 }, NOW + 1),
        bed(5, { x: 0, y: 15 }, NOW - 1),
        bed(6, FREE, NOW - 1),
      ],
    });
    expect(load(stored)).toEqual({
      ...stored,
      schemaVersion: 4,
      objects: [bush(2, OTHER_FREE), bed(6, FREE, NOW - 1)],
    });
  });
});

describe('farma z wersji 3: anulowane czynności', () => {
  it.each(TAKEN_TILES)('czynność na ($x, $y) znika, a energia wraca', (tile) => {
    const stored = storedV3({ queue: queueOf(action(4, tile, 'clear', 4)) });
    expect(load(stored)).toEqual({
      ...stored,
      schemaVersion: 4,
      energy: { value: 15, regenFrom: NOW - 5 },
      queue: queueOf(),
    });
  });

  const kept = [action(5, FREE, 'clear', 2), action(8, OTHER_FREE, 'till', 1)] as const;
  const dropped = action(6, TAKEN, 'clear', 2);

  it.each([
    ['pierwsza', [dropped, ...kept]],
    ['środkowa', [kept[0], dropped, kept[1]]],
    ['ostatnia', [...kept, dropped]],
  ])('znika %s z kolejki, a pozostałe zachowują kolejność i początek', (_name, actions) => {
    const stored = storedV3({ queue: queueOf(...actions) });
    expect(load(stored)).toEqual({
      ...stored,
      schemaVersion: 4,
      energy: { value: 13, regenFrom: NOW - 5 },
      queue: queueOf(...kept),
    });
  });

  it.each([
    { value: 0, costs: [1, 4, 6], expected: 11 },
    { value: 14, costs: [6], expected: 20 },
    { value: 15, costs: [6], expected: 20 },
    { value: 9, costs: [1, 6, 6], expected: 20 },
    { value: 20, costs: [6], expected: 20 },
    { value: 7, costs: [0], expected: 7 },
  ])('energia $value i koszty $costs dają $expected', ({ value, costs, expected }) => {
    const tiles = [TAKEN, OTHER_TAKEN, { x: 0, y: 15 }];
    const stored = storedV3({
      energy: { value, regenFrom: NOW - 5 },
      queue: queueOf(
        ...costs.map((cost, index) => action(index + 1, tiles[index] as Tile, 'clear', cost)),
      ),
    });
    const state = load(stored);
    expect(state.energy).toEqual({ value: expected, regenFrom: NOW - 5 });
    expect(state.queue.actions).toEqual([]);
  });

  it('zwraca zapisany koszt, a nie dzisiejszy z tabeli', () => {
    const stored = storedV3({ queue: queueOf(action(1, TAKEN, 'till', 5)) });
    expect(load(stored).energy.value).toBe(16);
  });

  it('nasiona z anulowanego siania wracają do ekwipunku', () => {
    const stored = storedV3({
      objects: [bed(1, TAKEN), bed(2, OTHER_TAKEN), bed(3, FREE)],
      queue: queueOf(
        sowing(1, TAKEN, 'tomato'),
        sowing(2, FREE, 'grain'),
        sowing(3, OTHER_TAKEN, 'tomato'),
      ),
    });
    expect(load(stored)).toEqual({
      ...stored,
      schemaVersion: 4,
      energy: { value: 13, regenFrom: NOW - 5 },
      objects: [bed(3, FREE)],
      inventory: {
        ...stored.inventory,
        seeds: { grain: 1, potato: 2, carrot: 3, tomato: 6 },
      },
      queue: queueOf(sowing(2, FREE, 'grain')),
    });
  });

  it('zbiór znika razem z grządką, bez plonu i XP', () => {
    const stored = storedV3({
      objects: [bed(1, TAKEN, NOW - MINUTE)],
      queue: queueOf(action(1, TAKEN, 'harvest', 0)),
    });
    const state = settleFarm(load(stored), NOW + 10 * MINUTE);
    expect(state).toMatchObject({ xp: 84, objects: [], queue: { actions: [] } });
    expect(state.inventory).toEqual(stored.inventory);
  });

  it('czynność skończona po ostatnim zapisie też jest anulowana', () => {
    const stored = storedV3({ queue: queueOf(action(1, TAKEN, 'till', 1)) });
    const state = settleFarm(load(stored), NOW + 6 * MINUTE);
    expect(state.objects).toEqual(stored.objects);
    // 11 z zapisu, 1 zwrotu i 2 odnowione: punkt co 3 minuty.
    expect(state.energy.value).toBe(14);
  });
});

describe('farma z wersji 3: każdy odczyt daje to samo', () => {
  const stored = storedV3({
    objects: [bush(1, { x: 1, y: 17 }), bush(2, OTHER_FREE)],
    queue: queueOf(sowing(1, TAKEN, 'grain'), action(2, FREE), action(3, OTHER_TAKEN)),
  });

  it('wynik nie zależy od chwili odczytu', () => {
    vi.useFakeTimers();
    const results = [NOW - MINUTE, NOW, NOW + 60 * MINUTE].map((time) => {
      vi.setSystemTime(time);
      return load(stored);
    });
    expect(results[0]?.queue).toEqual(queueOf(action(2, FREE)));
    expect(results[1]).toEqual(results[0]);
    expect(results[2]).toEqual(results[0]);
  });

  it('trwająca czynność kończy się o tej samej porze mimo kolejnych odczytów', () => {
    const finishesAt = stored.queue.startedAt + 5 * MINUTE;
    expect(settleFarm(load(stored), finishesAt - 1).queue.actions).toHaveLength(1);
    const done = settleFarm(load(stored), finishesAt);
    expect(done.queue.actions).toEqual([]);
    expect(done.objects).toContainEqual({ id: 40, type: 'bed', ...FREE, crop: null });
  });

  it('nie zmienia odczytanego zapisu', () => {
    const frozen = deepFreeze(JSON.parse(JSON.stringify(stored)));
    expect(loadFarmState(frozen)).toEqual(loadFarmState(frozen));
    expect(frozen).toEqual(stored);
  });

  it('po zapisie w wersji 4 nic nie wraca drugi raz', () => {
    const once = load(stored);
    expect(load(once)).toEqual(once);
  });
});

describe('farma z wersji 3: uszkodzony zapis', () => {
  const base = storedV3();
  const planned = action(1, TAKEN);
  const withActions = (...actions: unknown[]) => ({ ...base, queue: { ...base.queue, actions } });
  const withPlanned = (changes: object) => ({ ...withActions(planned), ...changes });

  it.each<[string, unknown]>([
    ['sam numer wersji', { schemaVersion: 3 }],
    ['obiekty null', { ...base, objects: null }],
    ['obiekty nie są listą', { ...base, objects: { length: 1 } }],
    ['obiekt null', { ...base, objects: [null] }],
    ['obiekt bez położenia', { ...base, objects: [{ id: 1, type: 'bed', crop: null }] }],
    ['kolejka null', { ...base, queue: null }],
    ['kolejka bez czynności', { ...base, queue: { startedAt: NOW, nextActionId: 1 } }],
    ['czynność null', withActions(null)],
    ['czynność bez komendy', withActions({ id: 1, energyCost: 1, durationMs: 1 })],
    ['komenda null', withActions({ ...planned, command: null })],
    ['brak energii', withPlanned({ energy: undefined })],
    ['energia jako tekst', withPlanned({ energy: { value: '11', regenFrom: NOW } })],
    ['energia ponad maksimum', withPlanned({ energy: { value: 21, regenFrom: NOW } })],
    ['anulowana czynność bez kosztu', withActions({ ...planned, energyCost: undefined })],
    ['koszt anulowanej czynności jako tekst', withActions({ ...planned, energyCost: '1' })],
    ['ujemny koszt anulowanej czynności', withActions({ ...planned, energyCost: -1 })],
    ['brak ekwipunku', { ...withActions(sowing(1, TAKEN, 'grain')), inventory: undefined }],
    ['brak nasion', { ...withActions(sowing(1, TAKEN, 'grain')), inventory: { products: {} } }],
    ['anulowane sianie nieznanej uprawy', withActions(sowing(1, TAKEN, 'wheat'))],
    ['ujemne monety', { ...base, coins: -1 }],
    ['nadmiarowe pole farmy', { ...base, level: 1 }],
    ['nadmiarowe pole kolejki', { ...base, queue: { ...base.queue, paused: true } }],
    ['nadmiarowe pole energii', withPlanned({ energy: { ...base.energy, max: 20 } })],
  ])('%s to invalidState', (_name, stored) => {
    expect(loadErrorCode(stored)).toBe('invalidState');
  });
});
