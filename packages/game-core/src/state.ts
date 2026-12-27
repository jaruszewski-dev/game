import {
  buildingAt,
  type CropId,
  cropIdSchema,
  ENERGY,
  isInArea,
  mapObstacleSchema,
  START,
  START_MAP,
  START_MAP_SIZE,
  type TilePosition,
} from '@osada/game-data';
import { z } from 'zod';
import { energyStateSchema } from './energy';
import { noSaturation, saturationSchema } from './market';

/**
 * Farmy są zapisane w bazie, więc zmiana kształtu stanu podbija wersję i wymaga migracji
 * w `MIGRATIONS`.
 */
export const FARM_SCHEMA_VERSION = 4;

/**
 * Pierwsza wersja z mapą 24×24. Starszą farmę `packages/db` zakłada od nowa, więc nie ma ona
 * migracji. Kolejne wersje tej liczby nie zmieniają: skasowałoby to farmy graczy.
 */
export const OLDEST_KEPT_SCHEMA_VERSION: number = 3;

const positiveInt = z.int().positive();
const nonNegativeInt = z.int().nonnegative();

const areaSchema = z.strictObject({
  x: z.int(),
  y: z.int(),
  width: positiveInt,
  height: positiveInt,
});

const obstacleObjectSchema = z.strictObject({
  id: positiveInt,
  type: z.literal('obstacle'),
  ...mapObstacleSchema.shape,
});

/** `grownAt` jest ustalane na koniec siania, więc zmiana balansu nie rusza rosnących roślin. */
const bedSchema = z.strictObject({
  id: positiveInt,
  type: z.literal('bed'),
  x: z.int(),
  y: z.int(),
  crop: z.strictObject({ cropId: cropIdSchema, grownAt: nonNegativeInt }).nullable(),
});

const farmObjectSchema = z.discriminatedUnion('type', [obstacleObjectSchema, bedSchema]);

/** Każda uprawa ma wpis, także zerowy. */
const cropCountsSchema = z.record(cropIdSchema, nonNegativeInt);

const inventorySchema = z.strictObject({ seeds: cropCountsSchema, products: cropCountsSchema });

/** Komenda czynności na polu; dodatkowe pola (np. `cropId`) należą do konkretnej czynności. */
export const tileCommandSchema = z.looseObject({ type: z.string(), x: z.int(), y: z.int() });

export type TileCommand = z.infer<typeof tileCommandSchema>;

/** Koszt i czas są zapisane przy dodaniu, więc zmiana balansu nie rusza czynności w kolejce. */
export type QueuedAction<C extends TileCommand = TileCommand> = {
  id: number;
  energyCost: number;
  durationMs: number;
  command: C;
};

const queuedActionSchema = z.strictObject({
  id: positiveInt,
  energyCost: nonNegativeInt,
  durationMs: positiveInt,
  command: tileCommandSchema,
});

/** `startedAt` to początek pierwszej (trwającej) czynności; przy pustej kolejce nic nie znaczy. */
const queueSchema = z
  .strictObject({
    startedAt: nonNegativeInt,
    nextActionId: positiveInt,
    actions: z.array(queuedActionSchema),
  })
  .refine(({ actions }) => new Set(actions.map(({ id }) => id)).size === actions.length, {
    error: 'Id czynności muszą być unikalne',
  })
  .refine(({ actions, nextActionId }) => actions.every(({ id }) => id < nextActionId), {
    error: 'Id czynności musi być mniejsze od nextActionId',
  })
  .refine(
    ({ actions }) =>
      new Set(actions.map(({ command }) => `${command.x},${command.y}`)).size === actions.length,
    { error: 'Na jednym polu może być tylko jedna czynność' },
  );

/** Pole poza mapą też jest zablokowane: nie należy do żadnego terenu. */
export const isUnlocked = (
  areas: readonly z.infer<typeof areaSchema>[],
  tile: TilePosition,
): boolean => areas.some((area) => isInArea(area, tile));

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
    inventory: inventorySchema,
    saturation: saturationSchema,
    queue: queueSchema,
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
    ({ objects, unlockedAreas }) => objects.every((object) => isUnlocked(unlockedAreas, object)),
    { error: 'Obiekt musi leżeć na odblokowanym terenie' },
  );

export type FarmState = z.infer<typeof farmStateSchema>;
export type FarmObject = z.infer<typeof farmObjectSchema>;
export type Bed = z.infer<typeof bedSchema>;

export const objectAt = ({ objects }: FarmState, { x, y }: TilePosition): FarmObject | undefined =>
  objects.find((object) => object.x === x && object.y === y);

export type FarmStateErrorCode = 'unknownSchemaVersion' | 'invalidState';

export class FarmStateError extends Error {
  readonly code: FarmStateErrorCode;

  constructor(code: FarmStateErrorCode, options?: ErrorOptions) {
    super(code, options);
    this.name = 'FarmStateError';
    this.code = code;
  }
}

const noCrops = (): Record<CropId, number> => ({ grain: 0, potato: 0, carrot: 0, tomato: 0 });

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
  inventory: { seeds: noCrops(), products: noCrops() },
  saturation: noSaturation(now),
  queue: { startedAt: now, nextActionId: 1, actions: [] },
});

const versionSchema = z.looseObject({ schemaVersion: z.int() });

type StoredState = z.infer<typeof versionSchema>;

/** Tylko to, czego dotyka krok z wersji 3; resztę stanu sprawdza na końcu bieżący schemat. */
const beforeBuildingsSchema = z.looseObject({
  energy: energyStateSchema,
  objects: z.array(z.looseObject({ x: z.int(), y: z.int() })),
  inventory: z.looseObject({ seeds: cropCountsSchema }),
  queue: z.looseObject({ actions: z.array(queuedActionSchema) }),
});
const sownCropSchema = z.looseObject({ cropId: cropIdSchema });

/**
 * Na mapie stanęły domek i pickup: z ich pól znikają obiekty, a czynności są anulowane ze zwrotem
 * energii i nasion. Odczyt nie zapisuje wyniku, więc krok nie może zależeć od bieżącego czasu.
 */
const clearBuildingTiles = (stored: StoredState): StoredState => {
  const { energy, objects, inventory, queue, ...rest } = beforeBuildingsSchema.parse(stored);
  const cancelled = queue.actions.filter(({ command }) => buildingAt(command));
  const refund = cancelled.reduce((sum, { energyCost }) => sum + energyCost, 0);
  const seeds = { ...inventory.seeds };
  for (const { command } of cancelled) {
    if (command.type === 'sow') seeds[sownCropSchema.parse(command).cropId] += 1;
  }
  return {
    ...rest,
    schemaVersion: 4,
    energy: { ...energy, value: Math.min(ENERGY.max, energy.value + refund) },
    objects: objects.filter((object) => !buildingAt(object)),
    inventory: { ...inventory, seeds },
    queue: { ...queue, actions: queue.actions.filter(({ command }) => !buildingAt(command)) },
  };
};

/**
 * Klucz to wersja, z której krok przenosi stan do następnej. Wynik sprawdza dopiero schemat,
 * a błąd zod z samego kroku też oznacza uszkodzony stan.
 */
const MIGRATIONS: Partial<Record<number, (stored: StoredState) => StoredState>> = {
  3: clearBuildingTiles,
};

const migrate = (stored: StoredState): StoredState => {
  let state = stored;
  while (state.schemaVersion !== FARM_SCHEMA_VERSION) {
    const step = MIGRATIONS[state.schemaVersion];
    if (!step) throw new FarmStateError('unknownSchemaVersion');
    state = step(state);
  }
  return state;
};

/** Przenosi stan odczytany z bazy do bieżącej wersji i go sprawdza; rzuca `FarmStateError`. */
export const loadFarmState = (stored: unknown): FarmState => {
  try {
    return farmStateSchema.parse(migrate(versionSchema.parse(stored)));
  } catch (error) {
    if (error instanceof z.ZodError) throw new FarmStateError('invalidState', { cause: error });
    throw error;
  }
};
