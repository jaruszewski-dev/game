import { applyCommand, createFarmState, type FarmObject, type FarmState } from '@osada/game-core';
import { START_MAP, type TilePosition } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import { cropStage, mapInstances } from './map-instances';
import type { Placement } from './models/model-instances';
import { MODELS, type ModelId } from './models/models';

const T0 = 1_800_000_000_000;
const MINUTE = 60_000;

// Czasy wzrostu z docs/specs/04-ekonomia.md.
const CROPS = [
  { cropId: 'grain', growthMs: 10 * MINUTE },
  { cropId: 'potato', growthMs: 20 * MINUTE },
  { cropId: 'carrot', growthMs: 30 * MINUTE },
  { cropId: 'tomato', growthMs: 40 * MINUTE },
] as const;

type CropId = (typeof CROPS)[number]['cropId'];
type Crop = { cropId: CropId; grownAt: number };
type Instance = { id: ModelId; variant: number; placement: Placement };

const bed = (id: number, { x, y }: TilePosition, crop: Crop | null = null): FarmObject => ({
  id,
  type: 'bed',
  x,
  y,
  crop,
});

const startObjects = createFarmState(T0).objects;
const manyTiles = Array.from({ length: 100 }, (_, i) => ({ x: i % 10, y: Math.floor(i / 10) }));

function instancesOf(objects: readonly FarmObject[], now = T0): Instance[] {
  return [...mapInstances([...objects], now)].flatMap(([key, placements]) => {
    const [id, variant] = key.split('/');
    return placements.map((placement) => ({
      id: id as ModelId,
      variant: Number(variant),
      placement,
    }));
  });
}

const isAt =
  ({ x, y }: TilePosition) =>
  ({ placement }: Instance) =>
    placement.x === x && placement.z === y;

/** Opis bez kolejności, do porównywania całych map. */
const summary = (instances: readonly Instance[]) =>
  instances
    .map(({ id, variant, placement: { x, y = 0, z, rotation = 0, scale = 1 } }) =>
      JSON.stringify([x, z, id, variant, y, rotation, scale]),
    )
    .sort();

describe('mapInstances: przeszkody', () => {
  it('mapa startowa: każda przeszkoda raz, swoim modelem, na środku swojego pola', () => {
    const drawn = instancesOf(startObjects).map(
      ({ id, placement }) => `${placement.x},${placement.z} ${id}`,
    );
    const expected = START_MAP.obstacles.map(({ x, y, obstacleId }) => `${x},${y} ${obstacleId}`);
    expect(drawn.sort()).toEqual(expected.sort());
  });

  it('modele stoją na ziemi i mają naturalną wielkość', () => {
    for (const { placement } of instancesOf(startObjects)) {
      expect(placement.y ?? 0).toBe(0);
      expect(placement.scale ?? 1).toBe(1);
    }
  });

  it('używa wszystkich wariantów i różnych obrotów', () => {
    const instances = instancesOf(startObjects);
    for (const id of ['tallGrass', 'bush', 'deadTree', 'smallTree', 'largeTree'] as const) {
      const variants = new Set(instances.filter((i) => i.id === id).map((i) => i.variant));
      expect([...variants].sort()).toEqual(
        Array.from({ length: MODELS[id].variants }, (_, variant) => variant),
      );
    }
    const rotations = new Set(instances.map(({ placement }) => placement.rotation));
    expect(rotations.size).toBeGreaterThan(100);
  });

  it('klucze wskazują istniejące modele i warianty, także przy ujemnych współrzędnych', () => {
    const objects = manyTiles.flatMap(({ x, y }, i): FarmObject[] => [
      { id: 2 * i + 1, type: 'obstacle', obstacleId: 'bush', x: x - 40, y: y - 40 },
      bed(2 * i + 2, { x: x - 20, y: y - 40 }, { cropId: 'grain', grownAt: T0 }),
    ]);
    const keys = [...mapInstances(objects, T0).keys()];
    expect(keys.length).toBeGreaterThan(0);
    for (const key of keys) {
      const [id, variant] = key.split('/');
      expect(MODELS).toHaveProperty([id as string]);
      expect(Array.from({ length: MODELS[id as ModelId].variants }, (_, v) => String(v))).toContain(
        variant,
      );
    }
    expect(instancesOf(objects)).toHaveLength(300);
  });

  it('pusta farma nie ma egzemplarzy', () => {
    expect(instancesOf([])).toEqual([]);
  });
});

describe('mapInstances: grządki i uprawy', () => {
  const FIELD = { x: 4, y: 20 };

  it('pusta grządka to sam model grządki', () => {
    const instances = instancesOf([bed(1, FIELD)]);
    expect(instances.map(({ id }) => id)).toEqual(['bed']);
    expect(instances.filter(isAt(FIELD))).toHaveLength(1);
  });

  it.each(CROPS)('$cropId: na grządce stoi roślina na etapie z czasu', ({ cropId, growthMs }) => {
    const objects = [bed(1, FIELD, { cropId, grownAt: T0 + growthMs })];
    const idsAt = (now: number) =>
      instancesOf(objects, now)
        .filter(isAt(FIELD))
        .map(({ id }) => id)
        .sort();
    expect(idsAt(T0)).toEqual(['bed', `${cropId}-sown`]);
    expect(idsAt(T0 + growthMs / 2)).toEqual(['bed', `${cropId}-growing`]);
    expect(idsAt(T0 + growthMs)).toEqual(['bed', `${cropId}-ready`]);
  });

  it('roślina stoi dokładnie jak jej grządka, a zagony biegną wzdłuż osi X', () => {
    const objects = manyTiles.map((tile, i) =>
      bed(i + 1, tile, { cropId: 'carrot', grownAt: T0 + i * MINUTE }),
    );
    const instances = instancesOf(objects);
    const rotations = new Set<number>();
    for (const tile of manyTiles) {
      const here = instances.filter(isAt(tile));
      const soil = here.find(({ id }) => id === 'bed');
      const plant = here.find(({ id }) => id !== 'bed');
      expect(here).toHaveLength(2);
      expect(plant?.placement).toEqual(soil?.placement);
      rotations.add(soil?.placement.rotation ?? 0);
    }
    expect([...rotations].sort()).toEqual([0, Math.PI]);
  });

  it('zasianie i wzrost nie zmieniają wyglądu grządki', () => {
    const bedOf = (crop: Crop | null, now: number) =>
      instancesOf([bed(1, FIELD, crop)], now).filter(({ id }) => id === 'bed');
    const empty = bedOf(null, T0);
    const crop: Crop = { cropId: 'tomato', grownAt: T0 + 40 * MINUTE };
    expect(bedOf(crop, T0)).toEqual(empty);
    expect(bedOf(crop, T0 + 40 * MINUTE)).toEqual(empty);
  });
});

describe('mapInstances: stałość', () => {
  const objects: FarmObject[] = [
    ...startObjects,
    bed(5000, { x: 5, y: 24 }, { cropId: 'grain', grownAt: T0 }),
    bed(5001, { x: 6, y: 24 }),
  ];

  it('usunięcie obiektu nie zmienia pozostałych', () => {
    for (const removed of [objects[0], objects[400], objects.at(-2)] as FarmObject[]) {
      const left = instancesOf(objects.filter((object) => object !== removed));
      const expected = instancesOf(objects).filter((instance) => !isAt(removed)(instance));
      expect(summary(left)).toEqual(summary(expected));
    }
  });

  it('wygląd zależy od pola, a nie od id ani kolejności obiektów', () => {
    const renumbered = objects.map((object, i) => ({ ...object, id: 9000 - i })).reverse();
    expect(summary(instancesOf(renumbered))).toEqual(summary(instancesOf(objects)));
  });
});

describe('cropStage', () => {
  it.each(CROPS)('$cropId: granice etapów', ({ cropId, growthMs }) => {
    const crop: Crop = { cropId, grownAt: T0 + growthMs };
    const third = growthMs / 3;
    expect(cropStage(crop, T0)).toBe('sown');
    expect(cropStage(crop, T0 + third - 1)).toBe('sown');
    expect(cropStage(crop, T0 + third)).toBe('growing');
    expect(cropStage(crop, crop.grownAt - 1)).toBe('growing');
    expect(cropStage(crop, crop.grownAt)).toBe('ready');
    // Rośliny nie więdną.
    expect(cropStage(crop, crop.grownAt + 30 * 24 * 60 * MINUTE)).toBe('ready');
  });

  it('czas sprzed zasiania (spóźniony zegar) to nadal „zasiane”', () => {
    expect(cropStage({ cropId: 'grain', grownAt: T0 + 10 * MINUTE }, T0 - 1)).toBe('sown');
  });

  it.each(CROPS)('$cropId: „gotowe” wtedy, gdy zasady pozwalają zebrać', ({ cropId }) => {
    const grownAt = T0 + 5 * MINUTE;
    const crop: Crop = { cropId, grownAt };
    const farm: FarmState = {
      ...createFarmState(T0),
      nextObjectId: 2,
      objects: [bed(1, { x: 5, y: 5 }, crop)],
    };
    for (const [now, ready] of [
      [grownAt - 1, false],
      [grownAt, true],
    ] as const) {
      expect(applyCommand(farm, { type: 'harvest', x: 5, y: 5 }, now).ok).toBe(ready);
      expect(cropStage(crop, now) === 'ready').toBe(ready);
    }
  });
});
