import { mapObstacleSchema, START, START_MAP, START_MAP_SIZE } from '@osada/game-data';
import { z } from 'zod';
import { energyStateSchema } from './energy';

/** Zmiana kształtu stanu podbija wersję i wymaga migracji w `loadFarmState`. */
export const FARM_SCHEMA_VERSION = 1;

const positiveInt = z.int().positive();
const nonNegativeInt = z.int().nonnegative();

const areaSchema = z.strictObject({
  x: z.int(),
  y: z.int(),
  width: positiveInt,
  height: positiveInt,
});

const farmObjectSchema = z.strictObject({
  id: positiveInt,
  type: z.literal('obstacle'),
  ...mapObstacleSchema.shape,
});

export const farmStateSchema = z
  .strictObject({
    schemaVersion: z.literal(FARM_SCHEMA_VERSION),
    coins: nonNegativeInt,
    xp: nonNegativeInt,
    queueLimit: positiveInt,
    energy: energyStateSchema,
    unlockedAreas: z.array(areaSchema).min(1),
    nextObjectId: positiveInt,
    objects: z.array(farmObjectSchema),
  })
  .refine(({ objects }) => new Set(objects.map(({ id }) => id)).size === objects.length, {
    error: 'Id obiektów muszą być unikalne',
  })
  .refine(({ objects, nextObjectId }) => objects.every(({ id }) => id < nextObjectId), {
    error: 'Id obiektu musi być mniejsze od nextObjectId',
  })
  .refine(
    ({ objects }) => new Set(objects.map(({ x, y }) => `${x},${y}`)).size === objects.length,
    { error: 'Na jednym polu może być tylko jeden obiekt' },
  )
  .refine(
    ({ objects, unlockedAreas }) =>
      objects.every(({ x, y }) =>
        unlockedAreas.some(
          (area) =>
            x >= area.x && x < area.x + area.width && y >= area.y && y < area.y + area.height,
        ),
      ),
    { error: 'Obiekt musi leżeć na odblokowanym terenie' },
  );

export type FarmState = z.infer<typeof farmStateSchema>;
export type FarmObject = z.infer<typeof farmObjectSchema>;

export type FarmStateErrorCode = 'unknownSchemaVersion' | 'invalidState';

export class FarmStateError extends Error {
  readonly code: FarmStateErrorCode;

  constructor(code: FarmStateErrorCode, options?: ErrorOptions) {
    super(code, options);
    this.name = 'FarmStateError';
    this.code = code;
  }
}

/** `now` to czas serwera w całkowitych milisekundach epoki; ułamek da niepoprawny stan. */
export const createFarmState = (now: number): FarmState => ({
  schemaVersion: FARM_SCHEMA_VERSION,
  coins: START.coins,
  xp: 0,
  queueLimit: START.queueLimit,
  energy: { value: START.energy, regenFrom: now },
  unlockedAreas: [{ x: 0, y: 0, width: START_MAP_SIZE, height: START_MAP_SIZE }],
  nextObjectId: START_MAP.obstacles.length + 1,
  objects: START_MAP.obstacles.map((obstacle, index) => ({
    id: index + 1,
    type: 'obstacle',
    ...obstacle,
  })),
});

const versionSchema = z.object({ schemaVersion: z.int() });

/** Sprawdza stan odczytany z bazy; rzuca `FarmStateError`. */
export const loadFarmState = (stored: unknown): FarmState => {
  const version = versionSchema.safeParse(stored);
  if (version.success && version.data.schemaVersion !== FARM_SCHEMA_VERSION) {
    throw new FarmStateError('unknownSchemaVersion');
  }
  const state = farmStateSchema.safeParse(stored);
  if (!state.success) throw new FarmStateError('invalidState', { cause: state.error });
  return state.data;
};
