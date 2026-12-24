import type { Bed, FarmObject } from '@osada/game-core';
import {
  CROPS,
  type CropId,
  OBSTACLES,
  type ObstacleId,
  type TilePosition,
} from '@osada/game-data';
import { CROP_STAGES, type CropStage } from './models/crops';
import type { Placement } from './models/model-instances';
import { cropModelId, MODELS, type ModelId } from './models/models';
import { createRandom, type Random } from './models/random';

type ModelVariant = { key: string; id: ModelId; variant: number };

const variantKey = (id: ModelId, variant: number) => `${id}/${variant}`;

const MAP_MODEL_IDS: readonly ModelId[] = [
  ...(Object.keys(OBSTACLES) as ObstacleId[]),
  'bed',
  ...(Object.keys(CROPS) as CropId[]).flatMap((cropId) =>
    CROP_STAGES.map((stage) => cropModelId(cropId, stage)),
  ),
];

/** Wszystko, co może stać na mapie, także to, czego teraz na niej nie ma. */
export const MAP_MODELS: readonly ModelVariant[] = MAP_MODEL_IDS.flatMap((id) =>
  Array.from({ length: MODELS[id].variants }, (_, variant) => ({
    key: variantKey(id, variant),
    id,
    variant,
  })),
);

/** Tylko wygląd: „gotowe” wypada dokładnie wtedy, gdy zasady pozwalają zebrać plon. */
export function cropStage({ cropId, grownAt }: NonNullable<Bed['crop']>, now: number): CropStage {
  if (now >= grownAt) return 'ready';
  const { growthMs } = CROPS[cropId];
  const elapsed = now - (grownAt - growthMs);
  return elapsed * 3 < growthMs ? 'sown' : 'growing';
}

/** Wygląd zależy od pola, więc nie zmienia się, gdy znikają albo dochodzą inne obiekty. */
const tileRandom = ({ x, y }: TilePosition): Random =>
  createRandom(Math.imul(x, 73_856_093) ^ Math.imul(y, 19_349_663));

/** Egzemplarze do narysowania; klucze jak w `MAP_MODELS`, bez modeli, których nie ma na mapie. */
export function mapInstances(
  objects: readonly FarmObject[],
  now: number,
): Map<string, Placement[]> {
  const instances = new Map<string, Placement[]>();
  const add = (id: ModelId, random: Random, placement: Placement) => {
    const key = variantKey(id, Math.floor(random.between(0, MODELS[id].variants)));
    const placements = instances.get(key);
    if (placements) placements.push(placement);
    else instances.set(key, [placement]);
  };

  for (const object of objects) {
    const random = tileRandom(object);
    const position = { x: object.x, z: object.y };
    if (object.type === 'obstacle') {
      const rotation = random.between(0, 2 * Math.PI);
      add(object.obstacleId, random, { ...position, rotation });
      continue;
    }
    // Zagony biegną wzdłuż osi X, więc grządka obraca się tylko o pół obrotu, razem z rośliną.
    const placement = { ...position, rotation: random.between(0, 1) < 0.5 ? 0 : Math.PI };
    add('bed', random, placement);
    if (object.crop) {
      add(cropModelId(object.crop.cropId, cropStage(object.crop, now)), random, placement);
    }
  }
  return instances;
}
