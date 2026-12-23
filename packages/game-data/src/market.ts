import type { Market, MarketEvent, MarketEventId, SellPrices } from './market-schemas';

/** Bazowe ceny sprzedaży w monetach; z nich rynek liczy cenę bieżącą. */
export const SELL_PRICES: Readonly<SellPrices> = {
  grain: 20,
  potato: 28,
  carrot: 36,
  tomato: 45,
};

/** Co `changeIntervalMs` najwyżej jedno wydarzenie, dla jednej losowej uprawy. */
export const MARKET_EVENTS: Readonly<Record<MarketEventId, Readonly<MarketEvent>>> = {
  highDemand: { chancePercent: 10, multiplierPercent: 150 },
  glut: { chancePercent: 10, multiplierPercent: 70 },
};

/** Zakres losowania zawiera oba końce; `saturationRecoveryMs` dotyczy jednej sztuki. */
export const MARKET: Readonly<Market> = {
  changeIntervalMs: 3_600_000,
  drawMinPercent: 60,
  drawMaxPercent: 140,
  saturationPerUnitPercent: 5,
  maxSaturationPercent: 50,
  saturationRecoveryMs: 600_000,
  minPrice: 15,
};
