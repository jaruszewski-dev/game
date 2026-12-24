import { beforeAll, describe, expect, it } from 'vitest';
import {
  createFarmState,
  type FarmState,
  type MarketFactors,
  marketFactors,
  marketHour,
  nextMarketChangeAt,
  priceTrend,
  saleTotal,
  saturationUnits,
  unitPrice,
} from './index';

// Oczekiwane liczby z docs/specs/04-ekonomia.md, sekcja „Rynek”. Mnożnik 1 to 20 000.
const T0 = 1_800_000_000_000;
const T0_HOUR = 500_000;
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const SEED = '000102030405060708090a0b0c0d0e0f';
const OTHER_SEED = '000102030405060708090a0b0c0d0e10';

const CROP_IDS = ['grain', 'potato', 'carrot', 'tomato'] as const;
type CropId = (typeof CROP_IDS)[number];

const farmWithSaturation = (cropId: CropId, units: number, recoverFrom = T0): FarmState => {
  const state = createFarmState(T0);
  return { ...state, saturation: { ...state.saturation, [cropId]: { units, recoverFrom } } };
};

describe('godzina rynku', () => {
  it.each([
    { now: 0, hour: 0, next: HOUR },
    { now: T0 - 1, hour: T0_HOUR - 1, next: T0 },
    { now: T0, hour: T0_HOUR, next: T0 + HOUR },
    { now: T0 + HOUR - 1, hour: T0_HOUR, next: T0 + HOUR },
    { now: T0 + HOUR, hour: T0_HOUR + 1, next: T0 + 2 * HOUR },
  ])('$now to godzina $hour, a kolejna zmiana jest o $next', ({ now, hour, next }) => {
    expect(marketHour(now)).toBe(hour);
    expect(nextMarketChangeAt(now)).toBe(next);
  });
});

describe('marketFactors', () => {
  // Policzone niezależnie (SipHash z OpenSSL): (losowanie godziny + losowanie poprzedniej) × wydarzenie.
  it.each<[string, number, MarketFactors]>([
    [
      'nadmiar marchwi',
      500_000,
      {
        grain: (122 + 101) * 100,
        potato: (65 + 131) * 100,
        carrot: (73 + 104) * 70,
        tomato: (117 + 89) * 100,
      },
    ],
    [
      'godzina po wydarzeniu',
      500_001,
      {
        grain: (63 + 122) * 100,
        potato: (72 + 65) * 100,
        carrot: (82 + 73) * 100,
        tomato: (72 + 117) * 100,
      },
    ],
    [
      'godzina przed wydarzeniem',
      500_013,
      {
        grain: (133 + 90) * 100,
        potato: (130 + 89) * 100,
        carrot: (103 + 84) * 100,
        tomato: (64 + 83) * 100,
      },
    ],
    [
      'duży popyt na ziemniaki',
      500_014,
      {
        grain: (138 + 133) * 100,
        potato: (140 + 130) * 150,
        carrot: (74 + 103) * 100,
        tomato: (80 + 64) * 100,
      },
    ],
    [
      'zaraz potem nadmiar ziemniaków',
      500_015,
      {
        grain: (128 + 138) * 100,
        potato: (97 + 140) * 70,
        carrot: (64 + 74) * 100,
        tomato: (129 + 80) * 100,
      },
    ],
  ])('ustalone ziarno i godzina: %s', (_name, hour, expected) => {
    expect(marketFactors(SEED, hour)).toEqual(expected);
  });

  it('to samo ziarno i godzina dają zawsze to samo', () => {
    const first = marketFactors(SEED, T0_HOUR);
    marketFactors(OTHER_SEED, T0_HOUR + 7);
    expect(marketFactors(SEED, T0_HOUR)).toEqual(first);
  });

  it('inne ziarno daje inny rynek', () => {
    expect(marketFactors(OTHER_SEED, T0_HOUR)).not.toEqual(marketFactors(SEED, T0_HOUR));
  });

  it.each([
    ['za krótkie', 'deadbeefcafebabe0123456789abcde'],
    ['za długie', 'deadbeefcafebabe0123456789abcdef0'],
    ['ze znakiem spoza hex', 'deadbeefcafebabe0123456789abcdeg'],
    ['ze znakiem spoza hex na początku', 'xeadbeefcafebabe0123456789abcdef'],
  ])('złe ziarno (%s) to błąd, który go nie ujawnia', (_name, seed) => {
    let error: unknown;
    try {
      marketFactors(seed, T0_HOUR);
    } catch (thrown) {
      error = thrown;
    }
    expect(error).toBeInstanceOf(Error);
    const { message, stack, cause } = error as Error;
    const text = [message, stack, String(cause), JSON.stringify(error)].join('\n');
    // Także fragment ziarna jest wyciekiem.
    for (let start = 0; start + 8 <= seed.length; start++) {
      expect(text.includes(seed.slice(start, start + 8))).toBe(false);
    }
  });
});

describe('marketFactors: rozkład w wielu godzinach', () => {
  const HOURS = 5000;
  let history: MarketFactors[] = [];

  beforeAll(() => {
    history = Array.from({ length: HOURS }, (_, index) => marketFactors(SEED, T0_HOUR + index));
  });

  const allFactors = () => history.flatMap((factors) => CROP_IDS.map((id) => factors[id]));

  // Bez wydarzenia mnożnik to wielokrotność 100 od 12 000 do 28 000; cokolwiek innego to wydarzenie.
  const surelyHasEvent = (factor: number) =>
    factor % 100 !== 0 || factor < 12_000 || factor > 28_000;
  // 70 × suma losowań daje resztę inną niż 0 i 50 dla 4 na 5 sum, a duży popyt nigdy.
  const surelyGlut = (factor: number) => factor % 50 !== 0;
  // 150 × nieparzysta suma losowań; powyżej 19 600 nie może to być nadmiar.
  const surelyHighDemand = (factor: number) => factor % 100 === 50 && factor > 19_600;

  const correlation = (xs: number[], ys: number[]) => {
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / xs.length;
    const [meanX, meanY] = [mean(xs), mean(ys)];
    const covariance = (as: number[], meanA: number, bs: number[], meanB: number) =>
      as.reduce((sum, a, index) => sum + (a - meanA) * ((bs[index] as number) - meanB), 0);
    return (
      covariance(xs, meanX, ys, meanY) /
      Math.sqrt(covariance(xs, meanX, xs, meanX) * covariance(ys, meanY, ys, meanY))
    );
  };

  it('zawsze jest całkowity i w granicach losowań oraz wydarzeń', () => {
    for (const factor of allFactors()) {
      expect(Number.isInteger(factor)).toBe(true);
      expect(factor).toBeGreaterThanOrEqual(8400);
      expect(factor).toBeLessThanOrEqual(42_000);
    }
  });

  it('wahanie osiąga oba końce: 0,6 i 1,4', () => {
    const factors = allFactors();
    expect(factors).toContain(12_000);
    expect(factors).toContain(28_000);
  });

  it('średnio jest bliski 1', () => {
    const factors = allFactors();
    const mean = factors.reduce((sum, factor) => sum + factor, 0) / factors.length;
    expect(mean).toBeGreaterThan(19_800);
    expect(mean).toBeLessThan(20_400);
  });

  it('w jednej godzinie wydarzenie ma najwyżej jedna uprawa', () => {
    for (const factors of history) {
      const crops = CROP_IDS.filter((id) => surelyHasEvent(factors[id]));
      expect(crops.length).toBeLessThanOrEqual(1);
    }
  });

  it('każde wydarzenie trafia się w około 10% godzin', () => {
    const factors = allFactors();
    const glutRate = factors.filter(surelyGlut).length / 0.8 / HOURS;
    const highDemandRate = factors.filter(surelyHighDemand).length / 0.5 / HOURS;
    expect(glutRate).toBeGreaterThan(0.08);
    expect(glutRate).toBeLessThan(0.12);
    expect(highDemandRate).toBeGreaterThan(0.08);
    expect(highDemandRate).toBeLessThan(0.12);
  });

  it.each(CROP_IDS)('wydarzenia trafiają w uprawę %s mniej więcej co czwarty raz', (cropId) => {
    const events = allFactors().filter(surelyHasEvent).length;
    const own = history.filter((factors) => surelyHasEvent(factors[cropId])).length;
    expect(own / events).toBeGreaterThan(0.18);
    expect(own / events).toBeLessThan(0.32);
  });

  it.each(CROP_IDS)('%s: sąsiednie godziny mają wspólne losowanie, dalsze nie', (cropId) => {
    const series = history.map((factors) => factors[cropId]);
    const lagged = (lag: number) => correlation(series.slice(0, -lag), series.slice(lag));
    expect(lagged(1)).toBeGreaterThan(0.35);
    expect(lagged(1)).toBeLessThan(0.6);
    expect(Math.abs(lagged(2))).toBeLessThan(0.07);
  });

  it('uprawy są losowane niezależnie', () => {
    for (const [index, first] of CROP_IDS.entries()) {
      for (const second of CROP_IDS.slice(index + 1)) {
        const value = correlation(
          history.map((factors) => factors[first]),
          history.map((factors) => factors[second]),
        );
        expect(Math.abs(value)).toBeLessThan(0.07);
      }
    }
  });
});

describe('unitPrice', () => {
  it.each([
    { name: 'mnożnik 1', factor: 20_000, prices: [20, 28, 36, 45] },
    { name: 'najniższe wahanie', factor: 12_000, prices: [15, 17, 22, 27] },
    { name: 'najwyższe wahanie', factor: 28_000, prices: [28, 39, 50, 63] },
    { name: 'duży popyt', factor: 30_000, prices: [30, 42, 54, 68] },
    { name: 'nadmiar', factor: 14_000, prices: [15, 20, 25, 32] },
    { name: 'najwyższe wahanie i duży popyt', factor: 42_000, prices: [42, 59, 76, 95] },
    { name: 'najniższe wahanie i nadmiar', factor: 8400, prices: [15, 15, 15, 19] },
  ])('bez nasycenia, $name', ({ factor, prices }) => {
    expect(CROP_IDS.map((id) => unitPrice(id, factor))).toEqual(prices);
    expect(CROP_IDS.map((id) => unitPrice(id, factor, 0))).toEqual(prices);
  });

  it('każda sztuka obniża cenę o 0,05 bazowej, najwyżej o 0,5', () => {
    const prices = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 15, 100].map((units) =>
      unitPrice('tomato', 20_000, units),
    );
    expect(prices).toEqual([45, 43, 41, 38, 36, 34, 32, 29, 27, 25, 23, 23, 23, 23]);
  });

  // Dokładnie .5 przed zaokrągleniem; liczone na ułamkach dziesiętnych wychodzi o 1 mniej.
  it.each([
    { cropId: 'grain', factor: 20_500, units: 1, price: 20 },
    { cropId: 'grain', factor: 25_500, units: 6, price: 20 },
    { cropId: 'potato', factor: 20_500, units: 3, price: 25 },
    { cropId: 'potato', factor: 25_500, units: 8, price: 25 },
    { cropId: 'carrot', factor: 20_500, units: 8, price: 23 },
    { cropId: 'tomato', factor: 14_000, units: 0, price: 32 },
    { cropId: 'tomato', factor: 23_000, units: 1, price: 50 },
    { cropId: 'tomato', factor: 14_000, units: 4, price: 23 },
  ] as const)('połówka w górę: $cropId, $factor, $units szt. to $price', (example) => {
    expect(unitPrice(example.cropId, example.factor, example.units)).toBe(example.price);
  });

  it('nigdy nie spada poniżej 15', () => {
    expect(unitPrice('grain', 20_000, 5)).toBe(15);
    expect(unitPrice('grain', 20_000, 6)).toBe(15);
    expect(unitPrice('grain', 8400, 10)).toBe(15);
    expect(unitPrice('tomato', 8400, 10)).toBe(15);
  });
});

describe('priceTrend', () => {
  it.each([
    { name: 'wzrost', cropId: 'grain', factor: 20_000, previous: 19_000, trend: 1 },
    { name: 'spadek', cropId: 'grain', factor: 19_000, previous: 20_000, trend: -1 },
    { name: 'bez zmian', cropId: 'grain', factor: 20_000, previous: 20_000, trend: 0 },
    { name: 'ta sama cena', cropId: 'grain', factor: 20_100, previous: 20_000, trend: 0 },
    { name: 'obie minimalne', cropId: 'grain', factor: 14_000, previous: 12_000, trend: 0 },
    { name: 'ponad minimum', cropId: 'tomato', factor: 14_000, previous: 12_000, trend: 1 },
  ] as const)('$name: $trend', ({ cropId, factor, previous, trend }) => {
    expect(priceTrend(cropId, factor, previous)).toBe(trend);
  });
});

describe('saturationUnits', () => {
  it.each([
    { elapsed: 0, units: 3 },
    { elapsed: 10 * MINUTE - 1, units: 3 },
    { elapsed: 10 * MINUTE, units: 2 },
    { elapsed: 20 * MINUTE - 1, units: 2 },
    { elapsed: 20 * MINUTE, units: 1 },
    { elapsed: 30 * MINUTE, units: 0 },
    { elapsed: 48 * HOUR, units: 0 },
    { elapsed: -HOUR, units: 3 },
  ])('z 3 sztuk po $elapsed ms zostaje $units', ({ elapsed, units }) => {
    expect(saturationUnits(farmWithSaturation('grain', 3), 'grain', T0 + elapsed)).toBe(units);
  });

  it('dotyczy tylko swojej uprawy', () => {
    const state = farmWithSaturation('carrot', 4);
    expect(CROP_IDS.map((id) => saturationUnits(state, id, T0))).toEqual([0, 0, 4, 0]);
  });
});

describe('saleTotal', () => {
  it('przykład ze specki: 5 zbóż przy cenie 20 to 90 monet', () => {
    expect(saleTotal(createFarmState(T0), 'grain', 5, 20_000, T0)).toBe(90);
  });

  it('jedna sztuka kosztuje tyle, ile bieżąca cena', () => {
    expect(saleTotal(farmWithSaturation('tomato', 3), 'tomato', 1, 20_000, T0)).toBe(38);
  });

  it('od 11. sztuki cena już nie spada', () => {
    // 45 + 43 + 41 + 38 + 36 + 34 + 32 + 29 + 27 + 25 = 350, potem 23 + 23
    expect(saleTotal(createFarmState(T0), 'tomato', 10, 20_000, T0)).toBe(350);
    expect(saleTotal(createFarmState(T0), 'tomato', 12, 20_000, T0)).toBe(396);
  });

  it('uwzględnia nasycenie odzyskane do tej chwili', () => {
    const state = farmWithSaturation('grain', 5);
    // Po 20 minutach zostają 3 sztuki: 17 + 16
    expect(saleTotal(state, 'grain', 2, 20_000, T0 + 20 * MINUTE)).toBe(33);
  });
});
