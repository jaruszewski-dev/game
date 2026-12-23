import { describe, expect, it } from 'vitest';
import {
  CROPS,
  MARKET,
  MARKET_EVENTS,
  marketEventsSchema,
  marketSchema,
  SELL_PRICES,
  sellPricesSchema,
} from './index';

// Wartości oczekiwane przepisane z docs/specs/04-ekonomia.md (Uprawy, Rynek).
// Mnożniki ze specki są zapisane w procentach, np. 0,05 to 5.
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

const validPrices = { grain: 1, potato: 1, carrot: 1, tomato: 1 };
const validEvent = { chancePercent: 10, multiplierPercent: 100 };
const validEvents = { highDemand: validEvent, glut: validEvent };
const validMarket = {
  changeIntervalMs: 1000,
  drawMinPercent: 50,
  drawMaxPercent: 150,
  saturationPerUnitPercent: 10,
  maxSaturationPercent: 40,
  saturationRecoveryMs: 1000,
  minPrice: 1,
};

describe('rynek: wartości ze specki', () => {
  it('bazowe ceny sprzedaży', () => {
    expect(SELL_PRICES).toEqual({ grain: 20, potato: 28, carrot: 36, tomato: 45 });
  });

  it('wydarzenia: szansa i mnożnik', () => {
    expect(MARKET_EVENTS).toEqual({
      highDemand: { chancePercent: 10, multiplierPercent: 150 },
      glut: { chancePercent: 10, multiplierPercent: 70 },
    });
  });

  it('wahanie, nasycenie i cena minimalna', () => {
    expect(MARKET).toEqual({
      changeIntervalMs: HOUR,
      drawMinPercent: 60,
      drawMaxPercent: 140,
      saturationPerUnitPercent: 5,
      maxSaturationPercent: 50,
      saturationRecoveryMs: 10 * MINUTE,
      minPrice: 15,
    });
  });

  it('cena minimalna równa się cenie nasion zboża', () => {
    expect(MARKET.minPrice).toBe(CROPS.grain.seedPrice);
  });

  it.each([
    ['grain', 15, 28],
    ['potato', 17, 39],
    ['carrot', 22, 50],
    ['tomato', 27, 63],
  ] as const)('zakres ceny %s bez nasycenia i wydarzeń: %i-%i', (crop, min, max) => {
    const priceAt = (percent: number) =>
      Math.max(MARKET.minPrice, Math.round((SELL_PRICES[crop] * percent) / 100));

    expect(priceAt(MARKET.drawMinPercent)).toBe(min);
    expect(priceAt(MARKET.drawMaxPercent)).toBe(max);
  });
});

describe('rynek: dane przechodzą walidację schematami', () => {
  it('ceny sprzedaży', () => {
    expect(sellPricesSchema.parse(SELL_PRICES)).toEqual(SELL_PRICES);
  });

  it('wydarzenia', () => {
    expect(marketEventsSchema.parse(MARKET_EVENTS)).toEqual(MARKET_EVENTS);
  });

  it('parametry rynku', () => {
    expect(marketSchema.parse(MARKET)).toEqual(MARKET);
  });
});

describe('rynek: schematy odrzucają błędne dane', () => {
  it('poprawne dane wzorcowe przechodzą', () => {
    expect(sellPricesSchema.safeParse(validPrices).success).toBe(true);
    expect(marketEventsSchema.safeParse(validEvents).success).toBe(true);
    expect(marketSchema.safeParse(validMarket).success).toBe(true);
  });

  it.each([
    ['brak uprawy', { grain: 1, potato: 1, carrot: 1 }],
    ['nieznana uprawa', { ...validPrices, pumpkin: 1 }],
    ['cena zero', { ...validPrices, grain: 0 }],
    ['cena ujemna', { ...validPrices, grain: -1 }],
    ['cena ułamkowa', { ...validPrices, grain: 1.5 }],
  ])('ceny sprzedaży: %s', (_name, value) => {
    expect(sellPricesSchema.safeParse(value).success).toBe(false);
  });

  it.each([
    ['brak wydarzenia', { highDemand: validEvent }],
    ['nieznane wydarzenie', { ...validEvents, drought: validEvent }],
    ['nadmiarowe pole', { ...validEvents, glut: { ...validEvent, extra: 1 } }],
    ['szansa zero', { ...validEvents, glut: { ...validEvent, chancePercent: 0 } }],
    ['szansa ułamkowa', { ...validEvents, glut: { ...validEvent, chancePercent: 0.1 } }],
    ['szansa ponad 100', { ...validEvents, glut: { ...validEvent, chancePercent: 101 } }],
    ['mnożnik zero', { ...validEvents, glut: { ...validEvent, multiplierPercent: 0 } }],
    ['mnożnik ułamkowy', { ...validEvents, glut: { ...validEvent, multiplierPercent: 0.7 } }],
    [
      'suma szans ponad 100',
      {
        highDemand: { ...validEvent, chancePercent: 60 },
        glut: { ...validEvent, chancePercent: 41 },
      },
    ],
  ])('wydarzenia: %s', (_name, value) => {
    expect(marketEventsSchema.safeParse(value).success).toBe(false);
  });

  it('wydarzenia: suma szans równa 100 jest dozwolona', () => {
    const events = {
      highDemand: { ...validEvent, chancePercent: 60 },
      glut: { ...validEvent, chancePercent: 40 },
    };
    expect(marketEventsSchema.safeParse(events).success).toBe(true);
  });

  const marketFields = Object.keys(validMarket);

  it.each(marketFields)('parametry rynku: %s musi być dodatnią liczbą całkowitą', (field) => {
    for (const value of [undefined, 0, -1, 1.5]) {
      const result = marketSchema.safeParse({ ...validMarket, [field]: value });
      expect(result.error?.issues.map(({ path }) => path)).toContainEqual([field]);
    }
  });

  it.each([
    ['nadmiarowe pole', { ...validMarket, extra: 1 }],
    ['minimum losowania ponad maksimum', { ...validMarket, drawMinPercent: 151 }],
    ['nasycenie za sztukę ponad maksimum', { ...validMarket, saturationPerUnitPercent: 41 }],
  ])('parametry rynku: %s', (_name, value) => {
    expect(marketSchema.safeParse(value).success).toBe(false);
  });
});
