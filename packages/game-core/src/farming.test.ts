import { describe, expect, it } from 'vitest';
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

// Koszty i czasy z docs/specs/01-rozgrywka.md („Uprawa”), ceny, wzrost, XP i poziomy z 04-ekonomia.md.
const T0 = 1_800_000_000_000;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
const TILL_MS = 5 * MINUTE;
const SOW_MS = 30 * SECOND;
const HARVEST_MS = 10 * SECOND;

const CROPS = [
  { cropId: 'grain', seedPrice: 15, growthMs: 10 * MINUTE, harvestXp: 3, unlockXp: 0 },
  { cropId: 'potato', seedPrice: 20, growthMs: 20 * MINUTE, harvestXp: 5, unlockXp: 30 },
  { cropId: 'carrot', seedPrice: 25, growthMs: 30 * MINUTE, harvestXp: 7, unlockXp: 80 },
  { cropId: 'tomato', seedPrice: 30, growthMs: 40 * MINUTE, harvestXp: 9, unlockXp: 150 },
] as const;

type CropId = (typeof CROPS)[number]['cropId'];
type Counts = Record<CropId, number>;
type Tile = { x: number; y: number };

const NONE: Counts = { grain: 0, potato: 0, carrot: 0, tomato: 0 };
const TALL_GRASS: FarmObject = { id: 1, type: 'obstacle', obstacleId: 'tallGrass', x: 3, y: 5 };
const FIELD = { x: 5, y: 5 };
const OTHER_FIELD = { x: 6, y: 5 };
const THIRD_FIELD = { x: 7, y: 5 };
const OUTSIDE = { x: 32, y: 5 };

const till = ({ x, y }: Tile): Command => ({ type: 'till', x, y });
const sow = ({ x, y }: Tile, cropId: CropId = 'grain'): Command => ({ type: 'sow', x, y, cropId });
const harvest = ({ x, y }: Tile): Command => ({ type: 'harvest', x, y });
const buySeeds = (cropId: CropId): Command => ({ type: 'buySeeds', cropId });
const cancel = (actionId: number): Command => ({ type: 'cancelAction', actionId });

const farm = (changes: Partial<FarmState> = {}): FarmState => ({
  ...createFarmState(T0),
  nextObjectId: 10,
  objects: [TALL_GRASS],
  ...changes,
});

const bed = (
  id: number,
  { x, y }: Tile,
  crop: { cropId: CropId; grownAt: number } | null = null,
): FarmObject => ({ id, type: 'bed', x, y, crop });

const withBeds = (...beds: FarmObject[]): Partial<FarmState> => ({
  objects: [TALL_GRASS, ...beds],
});
const withSeeds = (seeds: Partial<Counts>): Partial<FarmState> => ({
  inventory: { seeds: { ...NONE, ...seeds }, products: NONE },
});
const withEnergy = (value: number): Partial<FarmState> => ({ energy: { value, regenFrom: T0 } });

const GROWN = { cropId: 'grain', grownAt: T0 } as const;
const RIPE_BED = bed(2, FIELD, GROWN);

const objectOn = (state: FarmState, { x, y }: Tile): FarmObject | undefined =>
  state.objects.find((object) => object.x === x && object.y === y);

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
  command: Command,
  error: CommandErrorCode,
  now: number = T0,
): void => {
  expect(applyCommand(state, command, now)).toEqual({ ok: false, error });
};

describe('pełny obieg uprawy', () => {
  it.each(CROPS)('$cropId', ({ cropId, seedPrice, growthMs, harvestXp, unlockXp }) => {
    const bought = run(farm({ xp: unlockXp, coins: 100 }), T0, buySeeds(cropId));
    expect(bought.coins).toBe(100 - seedPrice);
    expect(bought.inventory).toEqual({ seeds: { ...NONE, [cropId]: 1 }, products: NONE });

    const tilling = run(bought, T0, till(FIELD));
    expect(tilling.energy.value).toBe(19);
    expect(objectOn(settleFarm(tilling, T0 + TILL_MS - 1), FIELD)).toBeUndefined();

    const tilledAt = T0 + TILL_MS;
    const tilled = settleFarm(tilling, tilledAt);
    expect(tilled.objects).toEqual([TALL_GRASS, bed(10, FIELD)]);
    expect(tilled.nextObjectId).toBe(11);
    expect(tilled.energy.value).toBe(20);

    const sowing = run(tilled, tilledAt, sow(FIELD, cropId));
    expect(sowing.energy.value).toBe(19);
    expect(sowing.inventory.seeds).toEqual(NONE);
    expect(objectOn(settleFarm(sowing, tilledAt + SOW_MS - 1), FIELD)).toEqual(bed(10, FIELD));

    const grownAt = tilledAt + SOW_MS + growthMs;
    const growing = settleFarm(sowing, tilledAt + SOW_MS);
    expect(objectOn(growing, FIELD)).toEqual(bed(10, FIELD, { cropId, grownAt }));
    expect(growing.queue.actions).toEqual([]);
    expect(growing.xp).toBe(unlockXp);

    expectRejection(growing, harvest(FIELD), 'notGrown', grownAt - 1);
    const harvesting = run(growing, grownAt, harvest(FIELD));
    expect(harvesting.energy.value).toBe(20);

    const before = settleFarm(harvesting, grownAt + HARVEST_MS - 1);
    expect(objectOn(before, FIELD)).toEqual(bed(10, FIELD, { cropId, grownAt }));
    expect(before.inventory.products).toEqual(NONE);
    expect(before.xp).toBe(unlockXp);

    const harvestedAt = grownAt + HARVEST_MS;
    const harvested = settleFarm(harvesting, harvestedAt);
    expect(harvested.objects).toEqual([TALL_GRASS, bed(10, FIELD)]);
    expect(harvested.inventory).toEqual({ seeds: NONE, products: { ...NONE, [cropId]: 1 } });
    expect(harvested.xp).toBe(unlockXp + harvestXp);
    expect(harvested.coins).toBe(100 - seedPrice);
    expect(loadFarmState(harvested)).toEqual(harvested);

    const resown = run(harvested, harvestedAt, buySeeds(cropId), sow(FIELD, cropId));
    const secondGrownAt = harvestedAt + SOW_MS + growthMs;
    const again = run(resown, secondGrownAt, harvest(FIELD));
    const finished = settleFarm(again, secondGrownAt + HARVEST_MS);
    expect(finished.objects).toEqual([TALL_GRASS, bed(10, FIELD)]);
    expect(finished.inventory.products).toEqual({ ...NONE, [cropId]: 2 });
    expect(finished.xp).toBe(unlockXp + 2 * harvestXp);
  });
});

describe('grządka', () => {
  it('kolejne grządki dostają kolejne id, a inne obiekty zostają', () => {
    const state = run(farm(), T0, till(FIELD), till(OTHER_FIELD));
    expect(state.energy.value).toBe(18);
    const settled = settleFarm(state, T0 + 2 * TILL_MS);
    expect(settled.objects).toEqual([TALL_GRASS, bed(10, FIELD), bed(11, OTHER_FIELD)]);
    expect(settled.nextObjectId).toBe(12);
  });

  it('powstaje na polu oczyszczonym z przeszkody', () => {
    const cleared = run(farm(), T0, { type: 'clear', x: 3, y: 5 });
    const now = T0 + 2 * MINUTE;
    const tilled = settleFarm(run(cleared, now, till(TALL_GRASS)), now + TILL_MS);
    expect(tilled.objects).toEqual([bed(10, TALL_GRASS)]);
  });

  it('zajęte pole: przeszkoda, pusta grządka, grządka z rośliną', () => {
    const state = farm(withBeds(RIPE_BED, bed(3, OTHER_FIELD)));
    expectRejection(state, till(TALL_GRASS), 'tileNotEmpty');
    expectRejection(state, till(FIELD), 'tileNotEmpty');
    expectRejection(state, till(OTHER_FIELD), 'tileNotEmpty');
  });

  it('grządki nie da się oczyścić', () => {
    const state = farm(withBeds(RIPE_BED, bed(3, OTHER_FIELD)));
    expectRejection(state, { type: 'clear', ...FIELD }, 'noObstacle');
    expectRejection(state, { type: 'clear', ...OTHER_FIELD }, 'noObstacle');
  });

  it('pole poza odblokowanym terenem', () => {
    expectRejection(farm(), till(OUTSIDE), 'tileLocked');
  });

  it('za mało energii; zajęte pole ma pierwszeństwo', () => {
    expectRejection(farm(withEnergy(0)), till(FIELD), 'notEnoughEnergy');
    expectRejection(farm(withEnergy(0)), till(TALL_GRASS), 'tileNotEmpty');
    expect(run(farm(withEnergy(1)), T0, till(FIELD)).energy.value).toBe(0);
  });
});

describe('sianie', () => {
  const BED = bed(2, FIELD);
  const OTHER_BED = bed(3, OTHER_FIELD);

  it('bierze nasiono przy dodaniu, więc jedno nie wystarczy na dwie grządki', () => {
    const state = run(
      farm({ ...withBeds(BED, OTHER_BED), ...withSeeds({ grain: 1, potato: 1 }) }),
      T0,
      sow(FIELD),
    );
    expect(state.inventory.seeds).toEqual({ ...NONE, potato: 1 });
    expectRejection(state, sow(OTHER_FIELD), 'noSeeds');
    expect(run(state, T0, sow(OTHER_FIELD, 'potato')).inventory.seeds).toEqual(NONE);
  });

  it('wzrost liczy się od końca siania, także czekającego i podczas długiej nieobecności', () => {
    const state = run(
      farm({ ...withBeds(BED, OTHER_BED), ...withSeeds({ grain: 1, tomato: 1 }) }),
      T0,
      sow(FIELD),
      sow(OTHER_FIELD, 'tomato'),
    );
    const settled = settleFarm(state, T0 + DAY);
    expect(settled.objects).toEqual([
      TALL_GRASS,
      bed(2, FIELD, { cropId: 'grain', grownAt: T0 + 30 * SECOND + 10 * MINUTE }),
      bed(3, OTHER_FIELD, { cropId: 'tomato', grownAt: T0 + 60 * SECOND + 40 * MINUTE }),
    ]);
    expect(settled.inventory.seeds).toEqual(NONE);
  });

  it('rosnąca roślina nie zajmuje robotnika', () => {
    const state = run(
      farm({ ...withBeds(BED), ...withSeeds({ grain: 1 }), queueLimit: 1 }),
      T0,
      sow(FIELD),
    );
    expectRejection(state, till(OTHER_FIELD), 'queueFull', T0 + SOW_MS - 1);
    const tilling = run(state, T0 + SOW_MS, till(OTHER_FIELD));
    expect(objectOn(settleFarm(tilling, T0 + SOW_MS + TILL_MS), OTHER_FIELD)).toEqual(
      bed(10, OTHER_FIELD),
    );
  });

  it('pole bez grządki: puste, z przeszkodą, z grządką w budowie', () => {
    const state = run(farm(withSeeds({ grain: 1 })), T0, till(FIELD));
    expectRejection(state, sow(OTHER_FIELD), 'noBed');
    expectRejection(state, sow(TALL_GRASS), 'noBed');
    expectRejection(state, sow(FIELD), 'tileBusy');
    expectRejection(state, sow(OUTSIDE), 'tileLocked');
  });

  it('zajęta grządka: roślina rosnąca i dojrzała', () => {
    const growing = bed(3, OTHER_FIELD, { cropId: 'grain', grownAt: T0 + DAY });
    const state = farm({ ...withBeds(RIPE_BED, growing), ...withSeeds({ potato: 1 }) });
    expectRejection(state, sow(FIELD, 'potato'), 'bedOccupied');
    expectRejection(state, sow(OTHER_FIELD, 'potato'), 'bedOccupied');
  });

  it('brak nasion tej uprawy', () => {
    const state = farm({ ...withBeds(BED), ...withSeeds({ potato: 1 }) });
    expectRejection(state, sow(FIELD, 'grain'), 'noSeeds');
  });

  it('kolejność odmów: noBed, bedOccupied, noSeeds, notEnoughEnergy', () => {
    const state = farm({ ...withBeds(RIPE_BED, OTHER_BED), ...withEnergy(0) });
    expectRejection(state, sow(THIRD_FIELD), 'noBed');
    expectRejection(state, sow(FIELD), 'bedOccupied');
    expectRejection(state, sow(OTHER_FIELD), 'noSeeds');
    expectRejection({ ...state, ...withSeeds({ grain: 1 }) }, sow(OTHER_FIELD), 'notEnoughEnergy');
  });
});

describe('zbiór', () => {
  it('nie kosztuje energii', () => {
    const state = run(farm({ ...withBeds(RIPE_BED), ...withEnergy(0) }), T0, harvest(FIELD));
    expect(state.energy).toEqual({ value: 0, regenFrom: T0 });
    expect(settleFarm(state, T0 + HARVEST_MS).inventory.products).toEqual({ ...NONE, grain: 1 });
  });

  it('opróżnia tylko wskazaną grządkę', () => {
    const other = bed(3, OTHER_FIELD, { cropId: 'potato', grownAt: T0 });
    const state = run(farm(withBeds(RIPE_BED, other)), T0, harvest(OTHER_FIELD));
    const settled = settleFarm(state, T0 + HARVEST_MS);
    expect(settled.objects).toEqual([TALL_GRASS, RIPE_BED, bed(3, OTHER_FIELD)]);
    expect(settled.inventory.products).toEqual({ ...NONE, potato: 1 });
  });

  it('roślina nie więdnie', () => {
    const state = run(farm(withBeds(RIPE_BED)), T0 + 365 * DAY, harvest(FIELD));
    const settled = settleFarm(state, T0 + 365 * DAY + HARVEST_MS);
    expect(settled.inventory.products).toEqual({ ...NONE, grain: 1 });
  });

  it('odmowa, nawet gdy roślina dojrzeje, zanim robotnik skończy poprzednią czynność', () => {
    const ripensSoon = bed(2, FIELD, { cropId: 'grain', grownAt: T0 + SECOND });
    const state = run(farm(withBeds(ripensSoon)), T0, till(OTHER_FIELD));
    expectRejection(state, harvest(FIELD), 'notGrown');
    expect(run(state, T0 + SECOND, harvest(FIELD)).queue.actions).toHaveLength(2);
  });

  it('pusta grządka i pole bez grządki', () => {
    const state = farm(withBeds(bed(2, FIELD)));
    expectRejection(state, harvest(FIELD), 'notGrown');
    expectRejection(state, harvest(OTHER_FIELD), 'noBed');
    expectRejection(state, harvest(TALL_GRASS), 'noBed');
    expectRejection(state, harvest(OUTSIDE), 'tileLocked');
  });

  it('awans uzupełnia energię w chwili zakończenia zbioru', () => {
    const state = run(
      farm({ xp: 27, ...withBeds(RIPE_BED), ...withEnergy(4) }),
      T0,
      harvest(FIELD),
    );
    const settled = settleFarm(state, T0 + MINUTE);
    expect(settled.xp).toBe(30);
    expect(settled.energy).toEqual({ value: 20, regenFrom: T0 + HARVEST_MS });
  });
});

describe('XP tylko za zbiór', () => {
  it('budowa grządki i sianie nie dają XP ani awansu', () => {
    const state = run(
      farm({ xp: 29, ...withBeds(bed(2, FIELD)), ...withSeeds({ grain: 1 }), ...withEnergy(5) }),
      T0,
      till(OTHER_FIELD),
      sow(FIELD),
    );
    const settled = settleFarm(state, T0 + TILL_MS + SOW_MS);
    expect(settled.queue.actions).toEqual([]);
    expect(settled.objects).toHaveLength(3);
    expect(settled.xp).toBe(29);
    expect(settled.energy).toEqual({ value: 4, regenFrom: T0 + 3 * MINUTE });
  });
});

describe('anulowanie', () => {
  it('budowy: energia wraca, grządki nie ma', () => {
    const queued = run(farm(withEnergy(10)), T0, till(FIELD));
    const cancelled = run(queued, T0 + MINUTE, cancel(1));
    expect(cancelled.energy.value).toBe(10);
    const later = settleFarm(cancelled, T0 + DAY);
    expect(later.objects).toEqual([TALL_GRASS]);
    expect(later.nextObjectId).toBe(10);
    expect(later.xp).toBe(0);
  });

  it('siania: energia i nasiono wracają, grządka zostaje pusta', () => {
    const start = farm({
      ...withBeds(bed(2, FIELD)),
      ...withSeeds({ grain: 1, carrot: 2 }),
      ...withEnergy(10),
    });
    const queued = run(start, T0, sow(FIELD, 'carrot'));
    expect(queued.inventory.seeds).toEqual({ ...NONE, grain: 1, carrot: 1 });

    const cancelled = run(queued, T0 + SOW_MS - 1, cancel(1));
    expect(cancelled.energy.value).toBe(10);
    expect(cancelled.inventory).toEqual(start.inventory);
    const later = settleFarm(cancelled, T0 + DAY);
    expect(later.objects).toEqual(start.objects);
    expect(later.xp).toBe(0);
  });

  it('czekającego siania: trwające kończy się normalnie', () => {
    const queued = run(
      farm({
        ...withBeds(bed(2, FIELD), bed(3, OTHER_FIELD)),
        ...withSeeds({ grain: 1, potato: 1 }),
      }),
      T0,
      sow(FIELD),
      sow(OTHER_FIELD, 'potato'),
    );
    const settled = settleFarm(run(queued, T0, cancel(2)), T0 + DAY);
    expect(settled.inventory.seeds).toEqual({ ...NONE, potato: 1 });
    expect(objectOn(settled, FIELD)).toMatchObject({ crop: { cropId: 'grain' } });
    expect(objectOn(settled, OTHER_FIELD)).toEqual(bed(3, OTHER_FIELD));
  });

  it('zbioru: roślina zostaje i można ją zebrać ponownie', () => {
    const queued = run(farm(withBeds(RIPE_BED)), T0, harvest(FIELD));
    const cancelled = run(queued, T0 + HARVEST_MS - 1, cancel(1));
    const later = settleFarm(cancelled, T0 + DAY);
    expect(later.objects).toEqual([TALL_GRASS, RIPE_BED]);
    expect(later.inventory).toEqual({ seeds: NONE, products: NONE });
    expect(later.xp).toBe(0);
    const again = run(later, T0 + DAY, harvest(FIELD));
    expect(settleFarm(again, T0 + DAY + HARVEST_MS).inventory.products.grain).toBe(1);
  });
});

describe('kupowanie nasion', () => {
  it('zmienia tylko monety i nasiona, także przy pełnej kolejce i bez energii', () => {
    const state = run(farm({ queueLimit: 1, ...withEnergy(1) }), T0, till(FIELD));
    expectRejection(state, till(OTHER_FIELD), 'queueFull');
    const bought = run(state, T0, buySeeds('grain'), buySeeds('grain'));
    expect(bought).toEqual({
      ...state,
      coins: 20,
      inventory: { seeds: { ...NONE, grain: 2 }, products: NONE },
    });
  });

  it.each(CROPS)('$cropId: cena $seedPrice co do monety', ({ cropId, seedPrice, unlockXp }) => {
    const bought = run(farm({ xp: unlockXp, coins: seedPrice }), T0, buySeeds(cropId));
    expect(bought.coins).toBe(0);
    expect(bought.inventory.seeds).toEqual({ ...NONE, [cropId]: 1 });
    const poor = farm({ xp: unlockXp, coins: seedPrice - 1 });
    expectRejection(poor, buySeeds(cropId), 'notEnoughCoins');
  });

  it.each([
    { cropId: 'potato', xp: 29 },
    { cropId: 'carrot', xp: 79 },
    { cropId: 'tomato', xp: 149 },
  ] as const)('$cropId: za niski poziom przy $xp XP', ({ cropId, xp }) => {
    expectRejection(farm({ xp }), buySeeds(cropId), 'levelTooLow');
    expectRejection(farm({ xp, coins: 0 }), buySeeds(cropId), 'levelTooLow');
  });

  it('liczy się poziom po zakończonych już czynnościach', () => {
    const state = run(farm({ xp: 27, ...withBeds(RIPE_BED) }), T0, harvest(FIELD));
    expectRejection(state, buySeeds('potato'), 'levelTooLow', T0 + HARVEST_MS - 1);
    expect(run(state, T0 + HARVEST_MS, buySeeds('potato')).inventory.seeds.potato).toBe(1);
  });
});

describe('czystość', () => {
  it('komendy i rozliczanie nie zmieniają argumentów', () => {
    const start = farm({
      ...withBeds(RIPE_BED, bed(3, OTHER_FIELD)),
      ...withSeeds({ grain: 1 }),
    });
    const queued = run(start, T0, harvest(FIELD), sow(OTHER_FIELD), till(THIRD_FIELD));
    for (const state of [start, queued]) {
      const before = JSON.parse(JSON.stringify(state));
      for (const command of [
        till(THIRD_FIELD),
        sow(OTHER_FIELD),
        harvest(FIELD),
        buySeeds('grain'),
        cancel(1),
        cancel(2),
      ]) {
        applyCommand(state, command, T0);
      }
      settleFarm(state, T0 + DAY);
      expect(state).toEqual(before);
    }
  });
});
