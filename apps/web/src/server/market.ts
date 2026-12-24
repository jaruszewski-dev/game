import type { FarmSnapshot } from '@osada/db';
import {
  type MarketFactors,
  marketFactors,
  marketHour,
  nextMarketChangeAt,
  priceTrend,
  saturationUnits,
  unitPrice,
} from '@osada/game-core';
import type { CropId } from '@osada/game-data';
import { ConfigError } from '../auth/safe-error';
import { isLocalUrl } from '../auth/secret';
import type { Market } from '../game/farm-api';

/** Wartość z .env.example. Repo jest publiczne, więc każdy mógłby z niej wyliczyć przyszłe ceny. */
const PUBLIC_PLACEHOLDER = '20c20bd95db90c1183ce6a7533d46c61';

/** Zwraca ziarno albo rzuca błąd, który nie zawiera jego wartości. */
export function checkMarketSeed(seed: string, baseURL: string): string {
  if (!/^[0-9a-f]{32}$/i.test(seed)) {
    throw new ConfigError('MARKET_SEED musi mieć dokładnie 32 znaki szesnastkowe');
  }
  if (seed.toLowerCase() === PUBLIC_PLACEHOLDER && !isLocalUrl(baseURL)) {
    throw new ConfigError('MARKET_SEED z .env.example działa tylko lokalnie: wygeneruj własne');
  }
  return seed;
}

export const marketFactorsAt = (seed: string, now: number): MarketFactors =>
  marketFactors(seed, marketHour(now));

/** Rynek widziany przez gracza w chwili `serverTime`. */
export function quoteMarket(seed: string, { state, serverTime }: FarmSnapshot): Market {
  const hour = marketHour(serverTime);
  const factors = marketFactors(seed, hour);
  const previous = marketFactors(seed, hour - 1);
  const quote = (cropId: CropId): Market['crops'][CropId] => ({
    price: unitPrice(cropId, factors[cropId], saturationUnits(state, cropId, serverTime)),
    trend: priceTrend(cropId, factors[cropId], previous[cropId]),
    factor: factors[cropId],
  });
  return {
    nextChangeAt: nextMarketChangeAt(serverTime),
    crops: {
      grain: quote('grain'),
      potato: quote('potato'),
      carrot: quote('carrot'),
      tomato: quote('tomato'),
    },
  };
}
