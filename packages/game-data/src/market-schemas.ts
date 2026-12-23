import { z } from 'zod';
import { cropIdSchema } from './schemas';

// Mnożniki, szanse i nasycenie w całych procentach (0,05 to 5), bo ułamki psują zaokrąglanie cen.
const positiveInt = z.int().positive();

export const sellPricesSchema = z.record(cropIdSchema, positiveInt);

export const marketEventIdSchema = z.enum(['highDemand', 'glut']);

export const marketEventSchema = z.strictObject({
  chancePercent: positiveInt.max(100),
  multiplierPercent: positiveInt,
});

export const marketEventsSchema = z
  .record(marketEventIdSchema, marketEventSchema)
  .refine(
    (events) =>
      Object.values(events).reduce((sum, { chancePercent }) => sum + chancePercent, 0) <= 100,
    { error: 'Suma szans wydarzeń nie może przekraczać 100%' },
  );

export const marketSchema = z
  .strictObject({
    changeIntervalMs: positiveInt,
    drawMinPercent: positiveInt,
    drawMaxPercent: positiveInt,
    saturationPerUnitPercent: positiveInt,
    maxSaturationPercent: positiveInt,
    saturationRecoveryMs: positiveInt,
    minPrice: positiveInt,
  })
  .refine(({ drawMinPercent, drawMaxPercent }) => drawMinPercent <= drawMaxPercent, {
    error: 'Minimum losowania nie może przekraczać maksimum',
  })
  .refine(
    ({ saturationPerUnitPercent, maxSaturationPercent }) =>
      saturationPerUnitPercent <= maxSaturationPercent,
    { error: 'Nasycenie za sztukę nie może przekraczać maksimum' },
  );

export type SellPrices = z.infer<typeof sellPricesSchema>;
export type MarketEventId = z.infer<typeof marketEventIdSchema>;
export type MarketEvent = z.infer<typeof marketEventSchema>;
export type MarketEvents = z.infer<typeof marketEventsSchema>;
export type Market = z.infer<typeof marketSchema>;
