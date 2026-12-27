import { START_MAP } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import {
  createFarmState,
  FARM_SCHEMA_VERSION,
  type FarmObject,
  type FarmState,
  FarmStateError,
  farmStateSchema,
  loadFarmState,
  OLDEST_KEPT_SCHEMA_VERSION,
  type QueuedAction,
} from './index';

// Wartości startowe z docs/specs/01-rozgrywka.md i 04-ekonomia.md.
const NOW = 1_800_000_000_000;
const OBSTACLE_COUNT = START_MAP.obstacles.length;

type Obstacle = Extract<FarmObject, { type: 'obstacle' }>;
type Bed = Extract<FarmObject, { type: 'bed' }>;

const farm = (changes: Partial<FarmState> = {}): FarmState => ({
  ...createFarmState(NOW),
  ...changes,
});

/** Nowa farma ze zmienionym pierwszym obiektem. */
const farmWithFirstObject = (changes: Partial<Obstacle>): FarmState => {
  const state = farm();
  const [first, ...rest] = state.objects;
  return { ...state, objects: [{ ...(first as Obstacle), ...changes }, ...rest] };
};

const EMPTY_BED: Bed = { id: 1, type: 'bed', x: 5, y: 5, crop: null };
const SOWN_BED: Bed = {
  id: 2,
  type: 'bed',
  x: 6,
  y: 5,
  crop: { cropId: 'tomato', grownAt: NOW + 1 },
};

/** Farma z jednym obiektem, także o kształcie niezgodnym z typem. */
const farmWithObject = (object: object): unknown => ({ ...farm(), objects: [object] });

/** Farma z ekwipunkiem, także o kształcie niezgodnym z typem. */
const farmWithInventory = (changes: { seeds?: object; products?: object }): unknown => ({
  ...farm(),
  inventory: { ...farm().inventory, ...changes },
});

/** Farma z nasyceniem, także o kształcie niezgodnym z typem. */
const farmWithSaturation = (changes: object): unknown => ({
  ...farm(),
  saturation: { ...farm().saturation, ...changes },
});

const queuedAction = (id: number, changes: Partial<QueuedAction> = {}): QueuedAction => ({
  id,
  energyCost: 1,
  durationMs: 30_000,
  command: { type: 'sow', x: id, y: 0, cropId: 'wheat' },
  ...changes,
});

const farmWithQueue = (...actions: QueuedAction[]): FarmState =>
  farm({ queue: { startedAt: NOW, nextActionId: 3, actions } });

const loadErrorCode = (stored: unknown): string => {
  try {
    loadFarmState(stored);
  } catch (error) {
    expect(error).toBeInstanceOf(FarmStateError);
    return (error as FarmStateError).code;
  }
  return 'brak błędu';
};

describe('createFarmState', () => {
  it('nowa farma ma wartości startowe ze specki', () => {
    const { objects: _objects, ...rest } = createFarmState(NOW);
    expect(rest).toEqual({
      schemaVersion: 4,
      coins: 50,
      xp: 0,
      queueLimit: 3,
      energy: { value: 20, regenFrom: NOW },
      unlockedAreas: [{ x: 0, y: 0, width: 24, height: 24 }],
      nextObjectId: OBSTACLE_COUNT + 1,
      inventory: {
        seeds: { grain: 0, potato: 0, carrot: 0, tomato: 0 },
        products: { grain: 0, potato: 0, carrot: 0, tomato: 0 },
      },
      saturation: {
        grain: { units: 0, recoverFrom: NOW },
        potato: { units: 0, recoverFrom: NOW },
        carrot: { units: 0, recoverFrom: NOW },
        tomato: { units: 0, recoverFrom: NOW },
      },
      queue: { startedAt: NOW, nextActionId: 1, actions: [] },
    });
    expect(FARM_SCHEMA_VERSION).toBe(4);
  });

  it('obiekty to przeszkody mapy startowej z kolejnymi id od 1', () => {
    expect(createFarmState(NOW).objects).toEqual(
      START_MAP.obstacles.map((obstacle, index) => ({
        id: index + 1,
        type: 'obstacle',
        ...obstacle,
      })),
    );
  });

  it('nowa farma przechodzi walidację', () => {
    const state = createFarmState(NOW);
    expect(farmStateSchema.parse(state)).toEqual(state);
  });

  it('zmiana jednej farmy nie wpływa na inną ani na mapę startową', () => {
    const untouched = createFarmState(NOW);
    const mapBefore = JSON.stringify(START_MAP);
    const changed = createFarmState(NOW);
    changed.energy.value = 0;
    changed.unlockedAreas[0].width = 1;
    changed.objects[0].x = 99;
    changed.objects.pop();
    changed.inventory.seeds.grain = 7;
    changed.inventory.products.grain = 7;
    changed.saturation.grain.units = 7;

    expect(untouched.energy.value).toBe(20);
    expect(untouched.unlockedAreas[0].width).toBe(24);
    expect(untouched.objects).toHaveLength(OBSTACLE_COUNT);
    expect(untouched.inventory.seeds.grain).toBe(0);
    expect(untouched.inventory.products.grain).toBe(0);
    expect(untouched.saturation.grain.units).toBe(0);
    expect(changed.saturation.potato.units).toBe(0);
    expect(createFarmState(NOW)).toEqual(untouched);
    expect(JSON.stringify(START_MAP)).toBe(mapBefore);
  });
});

describe('loadFarmState: poprawny stan', () => {
  it('zapis do JSON i odczyt dają ten sam stan', () => {
    const state = farm({ coins: 0, xp: 1234, energy: { value: 0, regenFrom: NOW } });
    expect(loadFarmState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('kolejka przechodzi przez JSON razem z dodatkowymi polami komend', () => {
    const state = farmWithQueue(queuedAction(1), queuedAction(2, { energyCost: 0 }));
    expect(loadFarmState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('grządki i ekwipunek przechodzą przez JSON', () => {
    const state = farm({
      objects: [EMPTY_BED, SOWN_BED],
      inventory: {
        seeds: { grain: 1, potato: 2, carrot: 3, tomato: 4 },
        products: { grain: 5, potato: 6, carrot: 7, tomato: 8 },
      },
    });
    expect(loadFarmState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('nasycenie rynku przechodzi przez JSON', () => {
    const state = farm({
      saturation: {
        grain: { units: 10, recoverFrom: NOW },
        potato: { units: 1, recoverFrom: NOW + 1 },
        carrot: { units: 0, recoverFrom: 0 },
        tomato: { units: 3, recoverFrom: NOW - 1 },
      },
    });
    expect(loadFarmState(JSON.parse(JSON.stringify(state)))).toEqual(state);
  });

  it('większy limit kolejki jest dozwolony, bo to parametr gracza', () => {
    expect(loadFarmState(farm({ queueLimit: 5 })).queueLimit).toBe(5);
  });

  it('obiekt może mieć ujemne współrzędne w dokupionym terenie', () => {
    const state: FarmState = {
      ...farmWithFirstObject({ x: -24, y: -1 }),
      unlockedAreas: [
        { x: 0, y: 0, width: 24, height: 24 },
        { x: -24, y: -24, width: 24, height: 24 },
      ],
    };
    expect(loadFarmState(state)).toEqual(state);
  });

  it('farma bez obiektów jest poprawna', () => {
    expect(loadFarmState(farm({ objects: [] })).objects).toEqual([]);
  });
});

describe('loadFarmState: zapis z mapy 32x32', () => {
  /** Przepisany dosłownie: nie zależy od bieżącego `createFarmState`. */
  const STORED_V1 = {
    schemaVersion: 1,
    coins: 137,
    xp: 84,
    queueLimit: 3,
    energy: { value: 11, regenFrom: NOW - 5 },
    unlockedAreas: [{ x: 0, y: 0, width: 32, height: 32 }],
    nextObjectId: 40,
    objects: [
      { id: 3, type: 'obstacle', obstacleId: 'tallGrass', x: 3, y: 5 },
      { id: 39, type: 'bed', x: 7, y: 24, crop: { cropId: 'carrot', grownAt: NOW + 77 } },
    ],
    inventory: {
      seeds: { grain: 1, potato: 2, carrot: 3, tomato: 4 },
      products: { grain: 5, potato: 6, carrot: 7, tomato: 8 },
    },
    queue: { startedAt: NOW - 10, nextActionId: 9, actions: [] },
  };
  const STORED_V2 = {
    ...STORED_V1,
    schemaVersion: 2,
    saturation: {
      grain: { units: 3, recoverFrom: NOW },
      potato: { units: 0, recoverFrom: NOW },
      carrot: { units: 0, recoverFrom: NOW },
      tomato: { units: 0, recoverFrom: NOW },
    },
  };

  // Taką farmę zakłada od nowa `packages/db`; wczytanie jej tutaj zostawiłoby stare id farmy.
  it.each([
    { version: 1, stored: STORED_V1 },
    { version: 2, stored: STORED_V2 },
  ])('wersji $version nie przenosi na nową mapę', ({ stored }) => {
    expect(loadErrorCode(stored)).toBe('unknownSchemaVersion');
  });

  it('najstarsza zachowywana wersja to pierwsza z mapą 24x24', () => {
    expect(OLDEST_KEPT_SCHEMA_VERSION).toBe(3);
  });
});

describe('loadFarmState: nieznana wersja', () => {
  it.each([0, FARM_SCHEMA_VERSION + 1])('wersja %i', (schemaVersion) => {
    expect(loadErrorCode({ ...farm(), schemaVersion })).toBe('unknownSchemaVersion');
  });

  it('nowsza wersja o innym kształcie to nadal nieznana wersja', () => {
    expect(loadErrorCode({ schemaVersion: FARM_SCHEMA_VERSION + 1, tiles: [] })).toBe(
      'unknownSchemaVersion',
    );
  });
});

describe('loadFarmState: niepoprawny stan', () => {
  const { coins: _coins, ...withoutCoins } = farm();
  const { queue: _queue, ...withoutQueue } = farm();
  const { inventory: _inventory, ...withoutInventory } = farm();
  const { saturation: _saturation, ...withoutSaturation } = farm();
  const { crop: _crop, ...bedWithoutCrop } = EMPTY_BED;
  const zeros = { grain: 0, potato: 0, carrot: 0, tomato: 0 };

  it.each<[string, unknown]>([
    ['null', null],
    ['undefined', undefined],
    ['tekst', 'farma'],
    ['pusty obiekt', {}],
    ['wersja jako tekst', { ...farm(), schemaVersion: String(FARM_SCHEMA_VERSION) }],
    ['brak monet', withoutCoins],
    ['nadmiarowe pole', { ...farm(), level: 1 }],
    ['nadmiarowe pole obiektu', farmWithFirstObject({ hp: 1 } as Partial<Obstacle>)],
    ['energia ponad maksimum', farm({ energy: { value: 21, regenFrom: NOW } })],
    ['ujemne monety', farm({ coins: -1 })],
    ['ułamkowe monety', farm({ coins: 0.5 })],
    ['ujemne XP', farm({ xp: -1 })],
    ['brak kolejki', withoutQueue],
    [
      'powtórzone id czynności',
      farmWithQueue(queuedAction(1), queuedAction(1, { command: { type: 'sow', x: 9, y: 9 } })),
    ],
    [
      'dwie czynności na jednym polu',
      farmWithQueue(queuedAction(1), queuedAction(2, { command: { type: 'clear', x: 1, y: 0 } })),
    ],
    ['id czynności równe nextActionId', farmWithQueue(queuedAction(3))],
    ['zerowy czas czynności', farmWithQueue(queuedAction(1, { durationMs: 0 }))],
    ['ujemny koszt czynności', farmWithQueue(queuedAction(1, { energyCost: -1 }))],
    [
      'nadmiarowe pole czynności',
      farmWithQueue({ ...queuedAction(1), startedAt: NOW } as QueuedAction),
    ],
    ['ułamkowe XP', farm({ xp: 1.5 })],
    ['zerowy limit kolejki', farm({ queueLimit: 0 })],
    ['pusta lista terenów', farm({ objects: [], unlockedAreas: [] })],
    [
      'zerowa szerokość terenu',
      farm({ objects: [], unlockedAreas: [{ x: 0, y: 0, width: 0, height: 24 }] }),
    ],
    [
      'nieznany typ obiektu',
      farmWithFirstObject({ type: 'castle' } as unknown as Partial<Obstacle>),
    ],
    [
      'nieznana przeszkoda',
      farmWithFirstObject({ obstacleId: 'rock' } as unknown as Partial<Obstacle>),
    ],
    ['powtórzone id', farmWithFirstObject({ id: 2 })],
    ['zerowe id', farmWithFirstObject({ id: 0 })],
    [
      'dwa obiekty na jednym polu',
      farmWithFirstObject({ x: farm().objects[1].x, y: farm().objects[1].y }),
    ],
    ['id równe nextObjectId', farm({ nextObjectId: OBSTACLE_COUNT })],
    ['obiekt za wschodnią granicą', farmWithFirstObject({ x: 24 })],
    ['obiekt za południową granicą', farmWithFirstObject({ y: 24 })],
    ['obiekt za zachodnią granicą', farmWithFirstObject({ x: -1 })],
    ['obiekt za północną granicą', farmWithFirstObject({ y: -1 })],
    ['brak ekwipunku', withoutInventory],
    ['nadmiarowe pole ekwipunku', farmWithInventory({ tools: {} } as { seeds?: object })],
    ['ujemna liczba nasion', farmWithInventory({ seeds: { ...zeros, grain: -1 } })],
    ['ułamkowa liczba nasion', farmWithInventory({ seeds: { ...zeros, grain: 0.5 } })],
    ['ujemna liczba produktów', farmWithInventory({ products: { ...zeros, tomato: -1 } })],
    ['brak uprawy w nasionach', farmWithInventory({ seeds: { grain: 0, potato: 0, carrot: 0 } })],
    ['brak uprawy w produktach', farmWithInventory({ products: { grain: 0 } })],
    ['nieznana uprawa w ekwipunku', farmWithInventory({ seeds: { ...zeros, pumpkin: 1 } })],
    ['brak nasycenia', withoutSaturation],
    ['nasycenie bez jednej uprawy', farmWithSaturation({ tomato: undefined })],
    ['nasycenie nieznanej uprawy', farmWithSaturation({ pumpkin: { units: 0, recoverFrom: 0 } })],
    ['ujemne nasycenie', farmWithSaturation({ grain: { units: -1, recoverFrom: NOW } })],
    ['nasycenie ponad limit', farmWithSaturation({ grain: { units: 11, recoverFrom: NOW } })],
    ['ułamkowe nasycenie', farmWithSaturation({ grain: { units: 0.5, recoverFrom: NOW } })],
    ['nasycenie bez recoverFrom', farmWithSaturation({ grain: { units: 1 } })],
    ['ujemne recoverFrom', farmWithSaturation({ grain: { units: 1, recoverFrom: -1 } })],
    ['ułamkowe recoverFrom', farmWithSaturation({ grain: { units: 1, recoverFrom: 0.5 } })],
    [
      'nadmiarowe pole nasycenia',
      farmWithSaturation({ grain: { units: 1, recoverFrom: NOW, price: 20 } }),
    ],
    ['grządka bez pola crop', farmWithObject(bedWithoutCrop)],
    ['grządka z obstacleId', farmWithObject({ ...EMPTY_BED, obstacleId: 'bush' })],
    ['przeszkoda z polem crop', farmWithFirstObject({ crop: null } as Partial<Obstacle>)],
    [
      'nieznana uprawa na grządce',
      farmWithObject({ ...EMPTY_BED, crop: { cropId: 'pumpkin', grownAt: NOW } }),
    ],
    ['roślina bez grownAt', farmWithObject({ ...EMPTY_BED, crop: { cropId: 'grain' } })],
    [
      'ułamkowe grownAt',
      farmWithObject({ ...EMPTY_BED, crop: { cropId: 'grain', grownAt: NOW + 0.5 } }),
    ],
    ['grządka poza terenem', farmWithObject({ ...EMPTY_BED, x: 24 })],
  ])('%s', (_name, stored) => {
    expect(loadErrorCode(stored)).toBe('invalidState');
  });
});
