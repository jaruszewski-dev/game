import { describe, expect, it } from 'vitest';
import {
  applyCommand,
  type Command,
  createFarmState,
  type FarmState,
  loadFarmState,
  type MarketFactors,
  saleTotal,
  saturationUnits,
  settleFarm,
} from './index';

// Liczby z docs/specs/04-ekonomia.md, sekcja „Rynek”. Mnożnik 1 to 20 000.
const T0 = 1_800_000_000_000;
const MINUTE = 60_000;
const RECOVERY = 10 * MINUTE;
const HARVEST_MS = 10_000;

type CropId = 'grain' | 'potato' | 'carrot' | 'tomato';
type Counts = Record<CropId, number>;

const NONE: Counts = { grain: 0, potato: 0, carrot: 0, tomato: 0 };
const MARKET: MarketFactors = { grain: 20_000, potato: 20_000, carrot: 20_000, tomato: 20_000 };

const sell = (cropId: CropId, amount: number): Command => ({ type: 'sell', cropId, amount });

const farm = (products: Partial<Counts>, changes: Partial<FarmState> = {}): FarmState => ({
  ...createFarmState(T0),
  inventory: { seeds: NONE, products: { ...NONE, ...products } },
  ...changes,
});

/** Wykonuje komendę, która ma się udać; wynik musi przejść zapis do JSON i odczyt. */
const run = (
  state: FarmState,
  command: Command,
  now: number = T0,
  market: MarketFactors = MARKET,
): FarmState => {
  const result = applyCommand(state, command, now, market);
  if (!result.ok) throw new Error(`Nieoczekiwana odmowa: ${result.error}`);
  expect(loadFarmState(JSON.parse(JSON.stringify(result.state)))).toEqual(result.state);
  return result.state;
};

const deepFreeze = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
};

describe('sprzedaż: przyjęta', () => {
  it('przykład ze specki: 5 zbóż przy cenie 20 daje 90 monet', () => {
    const state = farm({ grain: 7, potato: 2 });
    const sold = run(state, sell('grain', 5));

    expect(sold).toEqual({
      ...state,
      coins: 50 + 90,
      inventory: { seeds: NONE, products: { ...NONE, grain: 2, potato: 2 } },
      saturation: { ...state.saturation, grain: { units: 5, recoverFrom: T0 } },
    });
  });

  it('można sprzedać wszystko, co jest', () => {
    const sold = run(farm({ carrot: 1 }), sell('carrot', 1));
    expect(sold.coins).toBe(50 + 36);
    expect(sold.inventory.products).toEqual(NONE);
  });

  it('liczy mnożnik sprzedawanej uprawy', () => {
    const market = { grain: 12_000, potato: 28_000, carrot: 42_000, tomato: 14_000 };
    const state = farm({ grain: 1, potato: 1, carrot: 1, tomato: 1 });
    const earned = (cropId: CropId) => run(state, sell(cropId, 1), T0, market).coins - 50;
    expect((['grain', 'potato', 'carrot', 'tomato'] as const).map(earned)).toEqual([
      15, 39, 76, 32,
    ]);
  });

  it.each([1, 4, 12])('zysk z %i sztuk równa się saleTotal i sprzedaży po jednej', (amount) => {
    const now = T0 + 25 * MINUTE;
    const start = run(farm({ tomato: 20 }), sell('tomato', 4));
    const once = run(start, sell('tomato', amount), now);
    let oneByOne = start;
    for (let unit = 0; unit < amount; unit++) oneByOne = run(oneByOne, sell('tomato', 1), now);

    expect(once.coins - start.coins).toBe(saleTotal(start, 'tomato', amount, 20_000, now));
    expect(oneByOne).toEqual(once);
  });

  it('nie zajmuje robotnika ani energii i działa przy pełnej kolejce', () => {
    const actions = [1, 2, 3].map((id) => ({
      id,
      energyCost: 1,
      durationMs: MINUTE,
      command: { type: 'till', x: id, y: 0 },
    }));
    const state = farm(
      { grain: 1 },
      {
        objects: [],
        energy: { value: 0, regenFrom: T0 },
        queue: { startedAt: T0, nextActionId: 4, actions },
      },
    );
    const sold = run(state, sell('grain', 1));
    expect(sold.coins).toBe(70);
    expect(sold.queue).toEqual(state.queue);
    expect(sold.energy).toEqual(state.energy);
  });

  it('nie wymaga poziomu uprawy', () => {
    expect(run(farm({ tomato: 1 }), sell('tomato', 1)).coins).toBe(95);
  });

  it('plon ze zbioru zakończonego równo teraz można sprzedać', () => {
    const state = farm(
      {},
      {
        objects: [{ id: 1, type: 'bed', x: 5, y: 5, crop: { cropId: 'grain', grownAt: T0 } }],
      },
    );
    const harvesting = run(state, { type: 'harvest', x: 5, y: 5 });

    expect(applyCommand(harvesting, sell('grain', 1), T0 + HARVEST_MS - 1, MARKET)).toEqual({
      ok: false,
      error: 'notEnoughProducts',
    });
    expect(run(harvesting, sell('grain', 1), T0 + HARVEST_MS).coins).toBe(70);
  });

  it('nie zmienia przekazanego stanu ani mnożników', () => {
    const state = deepFreeze(farm({ grain: 5 }));
    const market = deepFreeze({ ...MARKET });
    const before = JSON.stringify([state, market]);
    run(state, sell('grain', 5), T0, market);
    expect(JSON.stringify([state, market])).toBe(before);
  });
});

describe('sprzedaż: nasycenie', () => {
  it('kolejna sprzedaż zaczyna od obniżonej ceny, a inne uprawy nie', () => {
    const first = run(farm({ grain: 10, potato: 1 }), sell('grain', 2));
    expect(run(first, sell('grain', 1)).coins - first.coins).toBe(18);
    expect(run(first, sell('potato', 1)).coins - first.coins).toBe(28);
  });

  it('po 20 minutach znika wpływ dwóch sztuk', () => {
    const first = run(farm({ grain: 10 }), sell('grain', 5));
    const second = run(first, sell('grain', 5), T0 + 2 * RECOVERY);
    // 17 + 16 + 15, a niżej cena minimalna
    expect(second.coins - first.coins).toBe(78);
    expect(saturationUnits(second, 'grain', T0 + 2 * RECOVERY)).toBe(8);
  });

  it('sztuki ponad limit 10 nie wydłużają powrotu ceny', () => {
    const sold = run(farm({ tomato: 15 }), sell('tomato', 15));
    const unitsAt = (elapsed: number) => saturationUnits(sold, 'tomato', T0 + elapsed);

    expect(sold.saturation.tomato).toEqual({ units: 10, recoverFrom: T0 });
    expect(unitsAt(0)).toBe(10);
    expect(unitsAt(RECOVERY - 1)).toBe(10);
    expect(unitsAt(RECOVERY)).toBe(9);
    expect(unitsAt(10 * RECOVERY - 1)).toBe(1);
    expect(unitsAt(10 * RECOVERY)).toBe(0);
  });

  it('rozpoczęty odcinek powrotu nie przepada przy kolejnej sprzedaży', () => {
    const first = run(farm({ grain: 10 }), sell('grain', 3));
    const second = run(first, sell('grain', 1), T0 + 15 * MINUTE);

    expect(second.saturation.grain).toEqual({ units: 3, recoverFrom: T0 + RECOVERY });
    expect(saturationUnits(second, 'grain', T0 + 2 * RECOVERY - 1)).toBe(3);
    expect(saturationUnits(second, 'grain', T0 + 2 * RECOVERY)).toBe(2);
  });

  it('sprzedaż przy pełnym nasyceniu nie opóźnia powrotu', () => {
    const first = run(farm({ grain: 20 }), sell('grain', 10));
    const second = run(first, sell('grain', 10), T0 + RECOVERY - 1);

    expect(saturationUnits(second, 'grain', T0 + RECOVERY - 1)).toBe(10);
    expect(saturationUnits(second, 'grain', T0 + RECOVERY)).toBe(9);
    expect(saturationUnits(second, 'grain', T0 + 10 * RECOVERY)).toBe(0);
  });

  it('po pełnym powrocie odliczanie rusza od nowej sprzedaży', () => {
    const first = run(farm({ grain: 2 }), sell('grain', 1));
    const later = T0 + 25 * MINUTE;
    const second = run(first, sell('grain', 1), later);

    expect(second.coins - first.coins).toBe(20);
    expect(saturationUnits(second, 'grain', later + RECOVERY - 1)).toBe(1);
    expect(saturationUnits(second, 'grain', later + RECOVERY)).toBe(0);
  });

  it('uprawy wracają niezależnie od siebie', () => {
    const first = run(farm({ grain: 2, carrot: 2 }), sell('grain', 2));
    const both = run(first, sell('carrot', 2), T0 + 5 * MINUTE);

    expect(saturationUnits(both, 'grain', T0 + RECOVERY)).toBe(1);
    expect(saturationUnits(both, 'carrot', T0 + RECOVERY)).toBe(2);
    expect(saturationUnits(both, 'carrot', T0 + 15 * MINUTE)).toBe(1);
  });

  it('rozliczanie farmy po drodze nie zmienia powrotu ceny', () => {
    const sold = run(farm({ grain: 5 }), sell('grain', 5));
    let settled = sold;
    for (let minute = 1; minute <= 25; minute++) {
      settled = settleFarm(settled, T0 + minute * MINUTE);
    }
    expect(saturationUnits(settled, 'grain', T0 + 3 * RECOVERY - 1)).toBe(3);
    expect(saturationUnits(settled, 'grain', T0 + 3 * RECOVERY)).toBe(2);
  });
});

describe('sprzedaż: odmowa i błędy', () => {
  it.each([
    { name: 'brak plonów', products: {}, amount: 1 },
    { name: 'o jeden za dużo', products: { grain: 4 }, amount: 5 },
    { name: 'są tylko inne plony', products: { potato: 9 }, amount: 1 },
  ])('za mało plonów: $name', ({ products, amount }) => {
    const state = deepFreeze(farm(products));
    expect(applyCommand(state, sell('grain', amount), T0, MARKET)).toEqual({
      ok: false,
      error: 'notEnoughProducts',
    });
  });

  it('nasiona to nie plony', () => {
    const state = farm({}, { inventory: { seeds: { ...NONE, grain: 5 }, products: NONE } });
    expect(applyCommand(state, sell('grain', 1), T0, MARKET)).toEqual({
      ok: false,
      error: 'notEnoughProducts',
    });
  });

  it('sprzedaż bez mnożników rynku to błąd wywołującego', () => {
    expect(() => applyCommand(farm({ grain: 1 }), sell('grain', 1), T0)).toThrow();
  });

  it('inne komendy nie potrzebują mnożników rynku', () => {
    const result = applyCommand(farm({}), { type: 'buySeeds', cropId: 'grain' }, T0);
    expect(result).toMatchObject({ ok: true, state: { coins: 35 } });
  });
});
