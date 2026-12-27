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

export const inventorySchema = z.strictObject({
  slots: positiveInt,
  stackSize: positiveInt,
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

/** Współrzędne mogą być ujemne: teren można dokupić także na zachód i północ. */
export const tilePositionSchema = z.strictObject({ x: z.int(), y: z.int() });

export const mapObstacleSchema = z.strictObject({
  x: z.int(),
  y: z.int(),
  obstacleId: obstacleIdSchema,
});

export const startMapSchema = z
  .strictObject({
    start: tilePositionSchema,
    obstacles: z.array(mapObstacleSchema),
  })
  .refine(
    ({ obstacles }) => new Set(obstacles.map(({ x, y }) => `${x},${y}`)).size === obstacles.length,
    { error: 'Na jednym polu może być tylko jedna przeszkoda' },
  )
  .refine(({ start, obstacles }) => !obstacles.some(({ x, y }) => x === start.x && y === start.y), {
    error: 'Pole startowe musi być puste',
  });

export type ObstacleId = z.infer<typeof obstacleIdSchema>;
export type CropId = z.infer<typeof cropIdSchema>;
export type ActionId = z.infer<typeof actionIdSchema>;
export type Obstacle = z.infer<typeof obstacleSchema>;
export type Crop = z.infer<typeof cropSchema>;
export type Action = z.infer<typeof actionSchema>;
export type Level = z.infer<typeof levelSchema>;
export type Start = z.infer<typeof startSchema>;
export type Energy = z.infer<typeof energySchema>;
export type Inventory = z.infer<typeof inventorySchema>;
export type TilePosition = z.infer<typeof tilePositionSchema>;
export type MapObstacle = z.infer<typeof mapObstacleSchema>;
export type StartMap = z.infer<typeof startMapSchema>;
