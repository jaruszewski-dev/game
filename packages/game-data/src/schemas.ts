import { z } from 'zod';

// Czas w milisekundach; energia, monety i XP to liczby całkowite.
const positiveInt = z.int().positive();
const nonNegativeInt = z.int().nonnegative();

export const obstacleIdSchema = z.enum(['tallGrass', 'bush', 'deadTree', 'smallTree', 'largeTree']);
export const cropIdSchema = z.enum(['grain', 'potato', 'carrot', 'tomato']);
export const actionIdSchema = z.enum(['till', 'sow', 'harvest']);

/** Klucz tłumaczenia, np. `crops.grain`. */
export const nameKeySchema = z.string().regex(/^[a-z][a-zA-Z]*(\.[a-z][a-zA-Z]*)+$/);

export const obstacleSchema = z.strictObject({
  nameKey: nameKeySchema,
  energyCost: positiveInt,
  durationMs: positiveInt,
});

export const cropSchema = z.strictObject({
  nameKey: nameKeySchema,
  seedPrice: positiveInt,
  growthMs: positiveInt,
  harvestXp: positiveInt,
  unlockLevel: positiveInt,
});

export const actionSchema = z.strictObject({
  nameKey: nameKeySchema,
  energyCost: nonNegativeInt,
  durationMs: positiveInt,
});

export const levelSchema = z.strictObject({
  level: positiveInt,
  totalXp: nonNegativeInt,
});

export const startSchema = z.strictObject({
  energy: nonNegativeInt,
  coins: nonNegativeInt,
  queueLimit: positiveInt,
});

export const energySchema = z.strictObject({
  max: positiveInt,
  regenIntervalMs: positiveInt,
});

export const obstaclesSchema = z.record(obstacleIdSchema, obstacleSchema);
export const cropsSchema = z.record(cropIdSchema, cropSchema);
export const actionsSchema = z.record(actionIdSchema, actionSchema);

export const levelsSchema = z
  .array(levelSchema)
  .min(1)
  .refine((levels) => levels.every(({ level }, index) => level === index + 1), {
    error: 'Poziomy muszą być numerowane kolejno od 1',
  })
  .refine(
    (levels) =>
      levels.every(({ totalXp }, index) =>
        index === 0 ? totalXp === 0 : totalXp > levels[index - 1].totalXp,
      ),
    { error: 'Progi XP muszą zaczynać się od 0 i ściśle rosnąć' },
  );

export type ObstacleId = z.infer<typeof obstacleIdSchema>;
export type CropId = z.infer<typeof cropIdSchema>;
export type ActionId = z.infer<typeof actionIdSchema>;
export type Obstacle = z.infer<typeof obstacleSchema>;
export type Crop = z.infer<typeof cropSchema>;
export type Action = z.infer<typeof actionSchema>;
export type Level = z.infer<typeof levelSchema>;
export type Start = z.infer<typeof startSchema>;
export type Energy = z.infer<typeof energySchema>;
