import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  type Command,
  type CommandErrorCode,
  createFarmState,
  type FarmObject,
  type FarmState,
  hasRoom,
  type InventorySlot,
  inventorySlots,
  loadFarmState,
  type MarketFactors,
  settleFarm,
} from './index';

// Liczby z docs/specs/01-rozgrywka.md („Ekwipunek”, „Uprawa”): 5 slotów po 30 sztuk.
const T0 = 1_800_000_000_000;
const SOW_MS = 30_000;
const HARVEST_MS = 10_000;
const DAY = 24 * 60 * 60 * 1000;
const MARKET: MarketFactors = { grain: 20_000, potato: 20_000, carrot: 20_000, tomato: 20_000 };

const CROP_IDS = ['grain', 'potato', 'carrot', 'tomato'] as const;
type CropId = (typeof CROP_IDS)[number];
type Counts = Record<CropId, number>;
type Tile = { x: number; y: number };

const NONE: Counts = { grain: 0, potato: 0, carrot: 0, tomato: 0 };
const [A, B, C, D] = [
  { x: 5, y: 5 },
  { x: 6, y: 5 },
  { x: 7, y: 5 },
  { x: 8, y: 5 },
] as const;

const sow = ({ x, y }: Tile, cropId: CropId = 'grain'): Command => ({ type: 'sow', x, y, cropId });
const harvest = ({ x, y }: Tile): Command => ({ type: 'harvest', x, y });
const buy = (cropId: CropId = 'grain'): Command => ({ type: 'buySeeds', cropId });
const sell = (cropId: CropId, amount: number): Command => ({ type: 'sell', cropId, amount });
const cancel = (actionId: number): Command => ({ type: 'cancelAction', actionId });

const items = (
  seeds: Partial<Counts> = {},
  products: Partial<Counts> = {},
): FarmState['inventory'] => ({
  seeds: { ...NONE, ...seeds },
  products: { ...NONE, ...products },
});

/** Bogata farma na 4. poziomie: o odmowie decyduje tylko ekwipunek. */
const farm = (inventory: FarmState['inventory'], ...objects: FarmObject[]): FarmState => ({
  ...createFarmState(T0),
  coins: 10_000,
  xp: 150,
  nextObjectId: 100,
  objects,
  inventory,
});

const emptyBed = ({ x, y }: Tile): FarmObject => ({ id: x, type: 'bed', x, y, crop: null });
const ripe = ({ x, y }: Tile, cropId: CropId = 'grain'): FarmObject => ({
  id: x,
  type: 'bed',
  x,
  y,
  crop: { cropId, grownAt: T0 },
});

/** Wykonuje komendy w chwili `now`; każdy wynik musi przejść zapis do JSON i odczyt. */
const run = (state: FarmState, now: number, ...commands: Command[]): FarmState =>
  commands.reduce((current, command) => {
    const result = applyCommand(current, command, now, MARKET);
    if (!result.ok) throw new Error(`Nieoczekiwana odmowa: ${result.error}`);
    expect(loadFarmState(JSON.parse(JSON.stringify(result.state)))).toEqual(result.state);
    return result.state;
  }, state);

/** Odmowa nie niesie nowego stanu i nie zmienia tego, który dostała. */
const expectRejection = (
  state: FarmState,
  command: Command,
  error: CommandErrorCode = 'inventoryFull',
  now: number = T0,
): void => {
  const before = JSON.parse(JSON.stringify(state));
  expect(applyCommand(state, command, now, MARKET)).toEqual({ ok: false, error });
  expect(state).toEqual(before);
};

/** Liczy sloty niezależnie od sprawdzanego kodu. */
const slotsUsed = ({ inventory }: FarmState): number =>
  [...Object.values(inventory.seeds), ...Object.values(inventory.products)].reduce(
    (sum, count) => sum + Math.ceil(count / 30),
    0,
  );

describe('sloty', () => {
  const grain = (count: number): InventorySlot => ({ kind: 'seeds', cropId: 'grain', count });

  it.each<[number, InventorySlot[]]>([
    [0, []],
    [1, [grain(1)]],
    [30, [grain(30)]],
    [31, [grain(30), grain(1)]],
    [60, [grain(30), grain(30)]],
    [150, [grain(30), grain(30), grain(30), grain(30), grain(30)]],
  ])('%i sztuk', (count, expected) => {
    expect(inventorySlots(items({ grain: count }))).toEqual(expected);
  });

  it('wszystkie 8 rodzajów: najpierw nasiona, potem plony, w kolejności upraw', () => {
    // Kolejność kluczy w zapisie z bazy jest dowolna i nie może zmienić slotów.
    const slots = inventorySlots({
      products: { tomato: 8, carrot: 7, potato: 36, grain: 5 },
      seeds: { tomato: 4, carrot: 33, potato: 2, grain: 1 },
    });
    expect(slots).toEqual([
      { kind: 'seeds', cropId: 'grain', count: 1 },
      { kind: 'seeds', cropId: 'potato', count: 2 },
      { kind: 'seeds', cropId: 'carrot', count: 30 },
      { kind: 'seeds', cropId: 'carrot', count: 3 },
      { kind: 'seeds', cropId: 'tomato', count: 4 },
      { kind: 'products', cropId: 'grain', count: 5 },
      { kind: 'products', cropId: 'potato', count: 30 },
      { kind: 'products', cropId: 'potato', count: 6 },
      { kind: 'products', cropId: 'carrot', count: 7 },
      { kind: 'products', cropId: 'tomato', count: 8 },
    ]);
  });

  it('pomijają rodzaje, których nie ma', () => {
    expect(inventorySlots(items({ tomato: 2 }, { potato: 3 }))).toEqual([
      { kind: 'seeds', cropId: 'tomato', count: 2 },
      { kind: 'products', cropId: 'potato', count: 3 },
    ]);
  });
});

describe('hasRoom', () => {
  it('liczy całą dokładaną ilość', () => {
    const empty = farm(items());
    expect(hasRoom(empty, 'products', 'grain', 150)).toBe(true);
    expect(hasRoom(empty, 'products', 'grain', 151)).toBe(false);
    const started = farm(items({ grain: 120 }, { carrot: 10 }));
    expect(hasRoom(started, 'products', 'carrot', 20)).toBe(true);
    expect(hasRoom(started, 'products', 'carrot', 21)).toBe(false);
  });

  it('nasiona i plon tej samej uprawy nie dzielą stosu', () => {
    const state = farm(items({ grain: 29, potato: 120 }));
    expect(hasRoom(state, 'seeds', 'grain', 1)).toBe(true);
    expect(hasRoom(state, 'products', 'grain', 1)).toBe(false);
  });
});

describe('zakup nasion', () => {
  it('31. nasiono wchodzi do wolnego slotu, a bez niego jest odmowa', () => {
    const four = farm(items({ grain: 30 }, { grain: 30, potato: 30, carrot: 30 }));
    expect(run(four, T0, buy()).inventory.seeds.grain).toBe(31);
    const five = farm(items({ grain: 30 }, { grain: 30, potato: 30, carrot: 30, tomato: 1 }));
    expectRejection(five, buy());
  });

  it('przy 5 zajętych slotach dokłada do niepełnego stosu aż do 30 sztuk', () => {
    const state = farm(items({ grain: 28, potato: 30 }, { grain: 1, carrot: 1, tomato: 1 }));
    const full = run(state, T0, buy(), buy());
    expect(full.inventory).toEqual(
      items({ grain: 30, potato: 30 }, { grain: 1, carrot: 1, tomato: 1 }),
    );
    expect(full.coins).toBe(10_000 - 2 * 15);
    expectRejection(full, buy());
  });

  it('nowy rodzaj potrzebuje wolnego slotu, nawet gdy inne stosy są niepełne', () => {
    const state = farm(items({ grain: 1, potato: 1, carrot: 1 }, { grain: 1, potato: 1 }));
    expectRejection(state, buy('tomato'));
    expect(run(state, T0, buy('carrot')).inventory.seeds.carrot).toBe(2);
  });

  it('za niski poziom i brak monet mają pierwszeństwo', () => {
    const full = farm(items({ grain: 150 }));
    expectRejection({ ...full, xp: 0, coins: 0 }, buy('tomato'), 'levelTooLow');
    expectRejection({ ...full, coins: 14 }, buy(), 'notEnoughCoins');
    expectRejection({ ...full, coins: 15 }, buy());
  });
});

describe('zlecenie zbioru', () => {
  it('bez miejsca jest odmowa, a plon czeka na grządce, aż gracz coś sprzeda', () => {
    const state = farm(items({ grain: 120 }, { potato: 30 }), ripe(A));
    expectRejection(state, harvest(A));

    const later = T0 + DAY;
    const sold = run(state, later, sell('potato', 30));
    expect(sold.objects).toEqual([ripe(A)]);
    const harvested = settleFarm(run(sold, later, harvest(A)), later + HARVEST_MS);
    expect(harvested.objects).toEqual([emptyBed(A)]);
    expect(harvested.inventory).toEqual(items({ grain: 120 }, { grain: 1 }));
  });

  it('sprzedaż części stosu nie zwalnia slotu dla innego plonu', () => {
    const state = farm(items({ grain: 120 }, { potato: 30 }), ripe(A), ripe(B, 'potato'));
    const sold = run(state, T0, sell('potato', 1));
    expectRejection(sold, harvest(A));
    expect(run(sold, T0, harvest(B)).queue.actions).toHaveLength(1);
  });

  it('liczy się plon z tej grządki, a nie inny rodzaj', () => {
    const state = farm(items({ grain: 120 }, { potato: 29 }), ripe(A), ripe(B, 'potato'));
    expectRejection(state, harvest(A));
    const settled = settleFarm(run(state, T0, harvest(B)), T0 + HARVEST_MS);
    expect(settled.inventory.products).toEqual({ ...NONE, potato: 30 });
  });

  it('wcześniejsze powody odmowy mają pierwszeństwo', () => {
    const growing: FarmObject = {
      ...emptyBed(B),
      type: 'bed',
      crop: { cropId: 'grain', grownAt: T0 + 1 },
    };
    const state = farm(items({ grain: 150 }), emptyBed(A), growing, ripe(C));
    expectRejection(state, harvest(D), 'noBed');
    expectRejection(state, harvest(A), 'notGrown');
    expectRejection(state, harvest(B), 'notGrown');
    expectRejection(state, harvest(C));
    const busy = run(state, T0, sow(A));
    expectRejection(busy, harvest(A), 'tileBusy');
    expectRejection({ ...busy, queueLimit: 1 }, harvest(C), 'queueFull');
  });
});

describe('rezerwacje', () => {
  it('trzy zbiory walczą o ostatnie miejsca w stosie', () => {
    const state = farm(items({ potato: 120 }, { grain: 28 }), ripe(A), ripe(B), ripe(C));
    const queued = run(state, T0, harvest(A), harvest(B));
    expectRejection(queued, harvest(C));
    // Trwający i zakończony zbiór zajmują tyle samo miejsca.
    expectRejection(queued, harvest(C), 'inventoryFull', T0 + HARVEST_MS - 1);
    expectRejection(queued, harvest(C), 'inventoryFull', T0 + HARVEST_MS);
    const settled = settleFarm(queued, T0 + DAY);
    expect(settled.inventory).toEqual(items({ potato: 120 }, { grain: 30 }));
    expectRejection(settled, harvest(C), 'inventoryFull', T0 + DAY);
  });

  it('pełna kolejka zbiorów mieści się w jednym wolnym slocie tylko dla jednej uprawy', () => {
    const inventory = items({ potato: 120 });
    const same = run(farm(inventory, ripe(A), ripe(B), ripe(C)), T0, ...[A, B, C].map(harvest));
    expect(settleFarm(same, T0 + DAY).inventory.products).toEqual({ ...NONE, grain: 3 });

    const mixed = run(farm(inventory, ripe(A), ripe(B, 'carrot'), ripe(C)), T0, harvest(A));
    expectRejection(mixed, harvest(B));
    expect(run(mixed, T0, harvest(C)).queue.actions).toHaveLength(2);
  });

  it('zakup nie zabiera miejsca zleconemu zbiorowi', () => {
    const state = run(farm(items({ grain: 119 }), ripe(A)), T0, harvest(A));
    const bought = run(state, T0, buy());
    expectRejection(bought, buy());
    expectRejection(bought, buy('potato'));
    expectRejection(bought, buy(), 'inventoryFull', T0 + HARVEST_MS);
    const settled = settleFarm(bought, T0 + HARVEST_MS);
    expect(settled.inventory).toEqual(items({ grain: 120 }, { grain: 1 }));
  });

  it('anulowany zbiór zwalnia miejsce', () => {
    const start = farm(items({ potato: 120 }), ripe(A), ripe(B, 'carrot'));
    const queued = run(start, T0, harvest(A));
    expectRejection(queued, harvest(B));
    const freed = run(queued, T0, cancel(1), harvest(B));
    const settled = settleFarm(freed, T0 + HARVEST_MS);
    expect(settled.inventory).toEqual(items({ potato: 120 }, { carrot: 1 }));
    expect(settled.objects).toEqual([ripe(A), emptyBed(B)]);
  });

  it('siane nasiono trzyma miejsce do końca siania, więc anulowanie się udaje', () => {
    const start = farm(items({ grain: 1, potato: 120 }), emptyBed(A), ripe(B));
    const sowing = run(start, T0, sow(A));
    expect(sowing.inventory.seeds.grain).toBe(0);
    for (const now of [T0, T0 + SOW_MS - 1]) {
      expectRejection(sowing, harvest(B), 'inventoryFull', now);
      expectRejection(sowing, buy('carrot'), 'inventoryFull', now);
      expect(run(sowing, now, cancel(1)).inventory).toEqual(start.inventory);
    }
    const sown = run(sowing, T0 + SOW_MS, harvest(B));
    expect(settleFarm(sown, T0 + DAY).inventory).toEqual(items({ potato: 120 }, { grain: 1 }));
  });

  it('siane nasiono liczy się do swojego stosu', () => {
    const start = farm(items({ grain: 30, potato: 120 }), emptyBed(A));
    const sowing = run(start, T0, sow(A));
    expect(sowing.inventory.seeds.grain).toBe(29);
    expectRejection(sowing, buy());
    expect(run(sowing, T0, cancel(1)).inventory).toEqual(start.inventory);
    expect(run(sowing, T0 + SOW_MS, buy()).inventory.seeds.grain).toBe(30);
  });

  it('czekające siania i zbiór w pełnej kolejce rezerwują razem', () => {
    const start = farm(
      items({ grain: 1, carrot: 1, potato: 60 }),
      emptyBed(A),
      emptyBed(B),
      ripe(C, 'tomato'),
    );
    const queued = run(start, T0, sow(A), sow(B, 'carrot'), harvest(C));
    expect(queued.inventory.seeds).toEqual({ ...NONE, potato: 60 });
    expectRejection(queued, buy('tomato'));
    const bought = run(queued, T0, buy());
    const cancelled = run(bought, T0, cancel(1), cancel(2));
    const settled = settleFarm(cancelled, T0 + DAY);
    expect(settled.inventory).toEqual(items({ grain: 2, carrot: 1, potato: 60 }, { tomato: 1 }));
    expect(slotsUsed(settled)).toBe(5);
  });

  it('oczyszczanie i budowa grządki niczego nie rezerwują', () => {
    const grass: FarmObject = { id: 1, type: 'obstacle', obstacleId: 'tallGrass', ...A };
    const state = run(
      farm(items({ grain: 149 }), grass),
      T0,
      { type: 'clear', ...A },
      { type: 'till', ...B },
    );
    expect(run(state, T0, buy()).inventory.seeds.grain).toBe(150);
  });

  it('żaden ciąg komend nie przekracza 5 slotów po zakończeniu ani po anulowaniu', () => {
    const tiles = Array.from({ length: 8 }, (_, index) => ({ x: index + 1, y: 5 }));
    const refused = new Set<string>();
    let cancelled = 0;
    for (let seed = 1; seed <= 20; seed += 1) {
      let random = seed;
      const pick = <T>(values: readonly T[]): T => {
        random = (random * 48_271) % 2_147_483_647;
        return values[random % values.length] as T;
      };
      // Blisko limitu: cztery sloty zajęte, stosy prawie pełne.
      let state = farm(
        items({ grain: 28, potato: 29 }, { grain: 29, carrot: 28 }),
        ...tiles.map((tile) => (pick([true, false]) ? ripe(tile, pick(CROP_IDS)) : emptyBed(tile))),
      );
      let now = T0;
      for (let step = 0; step < 100; step += 1) {
        now += pick([0, 1000, 15_000, 3_600_000]);
        state = settleFarm(state, now);
        const actions = state.queue.actions.map(({ id }) => id);
        const command = pick<Command>([
          buy(pick(CROP_IDS)),
          sow(pick(tiles), pick(CROP_IDS)),
          harvest(pick(tiles)),
          harvest(pick(tiles)),
          sell(pick(CROP_IDS), 1),
          ...(actions.length > 0 ? [cancel(pick(actions))] : []),
        ]);
        const result = applyCommand(state, command, now, MARKET);
        if (result.ok) state = result.state;
        else refused.add(`${command.type}:${result.error}`);

        expect(slotsUsed(settleFarm(state, now + DAY))).toBeLessThanOrEqual(5);
        const undone = run(state, now, ...state.queue.actions.map(({ id }) => cancel(id)));
        cancelled += state.queue.actions.length;
        expect(slotsUsed(undone)).toBeLessThanOrEqual(5);
      }
    }
    // Bez tego test mógłby przejść, nie dochodząc do limitu.
    expect(refused).toContain('buySeeds:inventoryFull');
    expect(refused).toContain('harvest:inventoryFull');
    expect(cancelled).toBeGreaterThan(100);
  });
});

describe('farma ponad limitem', () => {
  /** 8 rodzajów, każdy z niepełnym stosem. */
  const OVER = items(
    { grain: 1, potato: 2, carrot: 3, tomato: 4 },
    { grain: 5, potato: 6, carrot: 7, tomato: 8 },
  );

  it('wczytuje się bez strat i widać wszystkie jej sloty', () => {
    for (const inventory of [OVER, items({ grain: 1000 }, { tomato: 400 })]) {
      const state = farm(inventory);
      expect(loadFarmState(JSON.parse(JSON.stringify(state)))).toEqual(state);
      expect(settleFarm(state, T0 + DAY).inventory).toEqual(inventory);
      expect(inventorySlots(inventory)).toHaveLength(slotsUsed(state));
    }
  });

  it('nie da się dokładać, nawet do niepełnego stosu', () => {
    const state = farm(OVER, ripe(A));
    for (const cropId of CROP_IDS) expectRejection(state, buy(cropId));
    expectRejection(state, harvest(A));
  });

  it('można siać, a anulowanie oddaje nasiono', () => {
    const start = farm(OVER, emptyBed(A), emptyBed(B));
    const sowing = run(start, T0, sow(A), sow(B, 'tomato'));
    expect(run(sowing, T0, cancel(1), cancel(2)).inventory).toEqual(OVER);
    const sown = settleFarm(sowing, T0 + DAY);
    expect(sown.inventory).toEqual({ ...OVER, seeds: { ...OVER.seeds, grain: 0, tomato: 3 } });
  });

  it('można sprzedawać, a dokładać dopiero, gdy wynik mieści się w 5 slotach', () => {
    const start = farm(OVER, ripe(A, 'tomato'));
    const six = run(start, T0, sell('grain', 5), sell('potato', 6));
    expect(slotsUsed(six)).toBe(6);
    expectRejection(six, buy());
    expectRejection(six, harvest(A));
    const five = run(six, T0, sell('carrot', 7));
    const settled = settleFarm(run(five, T0, harvest(A), buy()), T0 + HARVEST_MS);
    expect(settled.inventory).toEqual(items({ ...OVER.seeds, grain: 2 }, { tomato: 9 }));
  });

  it('zbiór zlecony przed wprowadzeniem limitu kończy się i nic nie przepada', () => {
    const state: FarmState = {
      ...farm(items({ grain: 149 }), ripe(A, 'carrot')),
      queue: {
        startedAt: T0,
        nextActionId: 2,
        actions: [{ id: 1, energyCost: 0, durationMs: HARVEST_MS, command: harvest(A) as never }],
      },
    };
    // Stos nasion ma miejsce, ale razem ze zbiorem byłoby już 6 slotów.
    expectRejection(state, buy());
    const settled = settleFarm(state, T0 + HARVEST_MS);
    expect(settled.inventory).toEqual(items({ grain: 149 }, { carrot: 1 }));
    expect(settled.objects).toEqual([emptyBed(A)]);
    expect(settled.queue.actions).toEqual([]);
  });
});
