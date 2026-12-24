import {
  type CropId,
  cropIdSchema,
  MARKET,
  MARKET_EVENTS,
  type MarketEvent,
  SELL_PRICES,
} from '@osada/game-data';
import { z } from 'zod';
import { sipHash } from './siphash';
import type { FarmState } from './state';

/** Od tylu sztuk nasycenie już nie rośnie; nadwyżka nie wydłuża powrotu ceny. */
const MAX_SATURATION_UNITS = Math.ceil(
  MARKET.maxSaturationPercent / MARKET.saturationPerUnitPercent,
);

/** `units` to nasycenie w sztukach w chwili `recoverFrom` (ms epoki), od której cena wraca. */
const cropSaturationSchema = z.strictObject({
  units: z.int().nonnegative().max(MAX_SATURATION_UNITS),
  recoverFrom: z.int().nonnegative(),
});

export type CropSaturation = z.infer<typeof cropSaturationSchema>;

export const saturationSchema = z.record(cropIdSchema, cropSaturationSchema);

export const noSaturation = (recoverFrom: number): Record<CropId, CropSaturation> => ({
  grain: { units: 0, recoverFrom },
  potato: { units: 0, recoverFrom },
  carrot: { units: 0, recoverFrom },
  tomato: { units: 0, recoverFrom },
});

/**
 * Wahanie × wydarzenie dla każdej uprawy jako liczba całkowita: suma dwóch losowań w procentach
 * razy procent wydarzenia. Ułamki psułyby zaokrąglanie cen.
 */
export type MarketFactors = Record<CropId, number>;

/** Mnożnik 1: dwa losowania po 100% × wydarzenie 100%. */
const FACTOR_ONE = 20_000;
/** Jeden procent ceny bazowej w skali mnożnika. */
const FACTOR_PERCENT = FACTOR_ONE / 100;

const CROP_IDS = cropIdSchema.options;

/** Numer godziny rynku, od której zależą ceny. */
export const marketHour = (now: number): number => Math.floor(now / MARKET.changeIntervalMs);

export const nextMarketChangeAt = (now: number): number =>
  (marketHour(now) + 1) * MARKET.changeIntervalMs;

const drawPercent = (seed: string, hour: number, cropIndex: number): number => {
  const { drawMinPercent, drawMaxPercent } = MARKET;
  const range = BigInt(drawMaxPercent - drawMinPercent + 1);
  return drawMinPercent + Number(sipHash(seed, BigInt(hour), BigInt(cropIndex)) % range);
};

const eventAt = (
  seed: string,
  hour: number,
): { cropIndex: number; multiplierPercent: number } | null => {
  // Numer za ostatnią uprawą, żeby nie powtórzyć losowania żadnej z nich.
  const hash = sipHash(seed, BigInt(hour), BigInt(CROP_IDS.length));
  const roll = Number(hash % 100n);
  const { highDemand, glut } = MARKET_EVENTS;
  let event: MarketEvent;
  if (roll < highDemand.chancePercent) event = highDemand;
  else if (roll < highDemand.chancePercent + glut.chancePercent) event = glut;
  else return null;
  return {
    cropIndex: Number((hash / 100n) % BigInt(CROP_IDS.length)),
    multiplierPercent: event.multiplierPercent,
  };
};

/** Tylko dla serwera: `seed` (32 znaki szesnastkowe) jest tajne i nie może trafić do klienta. */
export const marketFactors = (seed: string, hour: number): MarketFactors => {
  const event = eventAt(seed, hour);
  const factor = (cropId: CropId): number => {
    const index = CROP_IDS.indexOf(cropId);
    const draws = drawPercent(seed, hour, index) + drawPercent(seed, hour - 1, index);
    return draws * (event?.cropIndex === index ? event.multiplierPercent : 100);
  };
  return {
    grain: factor('grain'),
    potato: factor('potato'),
    carrot: factor('carrot'),
    tomato: factor('tomato'),
  };
};

/** Cena sztuki przy nasyceniu `units`; domyślnie cena przed nasyceniem. */
export const unitPrice = (cropId: CropId, factor: number, units = 0): number => {
  const saturationPercent = Math.min(
    MARKET.maxSaturationPercent,
    units * MARKET.saturationPerUnitPercent,
  );
  // Jedno dzielenie na końcu, więc połówki są dokładne i zaokrąglają się w górę.
  const price = (SELL_PRICES[cropId] * (factor - FACTOR_PERCENT * saturationPercent)) / FACTOR_ONE;
  return Math.max(MARKET.minPrice, Math.round(price));
};

/** Kierunek zmiany ceny przed nasyceniem względem poprzedniej godziny. */
export const priceTrend = (cropId: CropId, factor: number, previousFactor: number): -1 | 0 | 1 => {
  const price = unitPrice(cropId, factor);
  const previous = unitPrice(cropId, previousFactor);
  if (price === previous) return 0;
  return price > previous ? 1 : -1;
};

/** Odejmuje sztuki, których wpływ zniknął do `now`; rozpoczęty odcinek powrotu nie przepada. */
const settleSaturation = ({ units, recoverFrom }: CropSaturation, now: number): CropSaturation => {
  const intervals = Math.floor((now - recoverFrom) / MARKET.saturationRecoveryMs);
  const recovered = Math.max(0, Math.min(intervals, units));
  return {
    units: units - recovered,
    recoverFrom: recoverFrom + recovered * MARKET.saturationRecoveryMs,
  };
};

/** Nasycenie po sprzedaży `amount` sztuk w chwili `now`. */
export const saturate = (
  saturation: CropSaturation,
  amount: number,
  now: number,
): CropSaturation => {
  const { units, recoverFrom } = settleSaturation(saturation, now);
  return {
    units: Math.min(MAX_SATURATION_UNITS, units + amount),
    recoverFrom: units === 0 ? now : recoverFrom,
  };
};

/** Liczba sztuk, które w chwili `now` nadal obniżają cenę. */
export const saturationUnits = (state: FarmState, cropId: CropId, now: number): number =>
  settleSaturation(state.saturation[cropId], now).units;

/** Zapłata za `amount` sztuk sprzedanych naraz; każda kolejna jest tańsza. */
export const saleTotal = (
  state: FarmState,
  cropId: CropId,
  amount: number,
  factor: number,
  now: number,
): number => {
  const units = saturationUnits(state, cropId, now);
  let total = 0;
  for (let sold = 0; sold < amount; sold++) total += unitPrice(cropId, factor, units + sold);
  return total;
};
