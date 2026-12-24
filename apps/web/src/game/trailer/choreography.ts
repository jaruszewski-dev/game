import type { CropId, ObstacleId } from '@osada/game-data';
import { type CharacterAnimation, WALK_SPEED } from '../character/animations';
import { facingTowards } from '../character/character-model';
import { CROP_STAGES, type CropStage } from '../models/crops';
import { cropModelId, MODELS, type ModelId } from '../models/models';
import { createRandom } from '../models/random';
import type { GroundPoint } from '../scene/grid';
import { PALETTE } from '../scene/palette';
import type { Burst } from './bursts';
import type { LiveProp, Pose } from './live-props';
import { type CameraPath, cameraPath, pop, progress, smooth } from './motion';
import type { Cue, ShotId } from './timeline';

// --- Postać -----------------------------------------------------------------

type Beat = { from: number; animation: CharacterAnimation; to?: GroundPoint; look?: GroundPoint };
type Role = { start: GroundPoint; beats: readonly Beat[] };

const TREE = { x: 1.05, z: 2.2 };
const FELL = 2.27;
const MOW_FIRST = 3.95;
const MOW_SECOND = 5.55;
const MOW_SPOT = { x: -0.35, z: 3.25 };
const MOW_NEXT = { x: -0.35, z: 4.15 };

const NEW_BED = { x: -1, z: 3 };
const NEXT_BED = { x: -2, z: 3 };
const TILL_HITS = [0.92, 2.27] as const;
const SOW_START = 2.9;
const CASTS = [SOW_START + 0.72, SOW_START + 1.6 + 0.72] as const;

const PICKS = [0.75, 2.35, 3.95] as const;
const PICKED: readonly GroundPoint[] = [
  { x: -1, z: 3 },
  { x: -2, z: 3 },
  { x: -1, z: 4 },
];

/** Bez wpisu postaci nie ma w ujęciu. */
export const ROLES: Readonly<Partial<Record<ShotId, Role>>> = {
  flyover: {
    start: { x: 1.9, z: 9.6 },
    beats: [{ from: 0, animation: 'walk', to: { x: 0.2, z: 3.1 } }],
  },
  clearing: {
    start: { x: 0.3, z: TREE.z },
    beats: [
      { from: 0, animation: 'chop', look: TREE },
      { from: 2.85, animation: 'walk', to: MOW_SPOT },
      { from: MOW_FIRST, animation: 'mow', look: { x: -0.35, z: 9 } },
      { from: MOW_FIRST + 0.85, animation: 'walk', to: MOW_NEXT },
      { from: MOW_SECOND, animation: 'mow', look: { x: -0.35, z: 9 } },
    ],
  },
  sowing: {
    start: { x: NEW_BED.x, z: 2.12 },
    beats: [
      { from: 0, animation: 'till', look: NEW_BED },
      { from: SOW_START, animation: 'sow', look: { x: -1.25, z: 3 } },
    ],
  },
  harvest: {
    start: { x: NEW_BED.x, z: 2.12 },
    beats: [{ from: 0, animation: 'sow', look: { x: -1.25, z: 3 } }],
  },
};

export type ActorState = GroundPoint & { facing: number; animation: CharacterAnimation };

export function actorAt({ shot, time }: Cue): ActorState | null {
  const role = ROLES[shot];
  if (!role) return null;
  let place = role.start;
  let facing = 0;
  let animation: CharacterAnimation = 'idle';
  for (const beat of role.beats) {
    if (time < beat.from) break;
    animation = beat.animation;
    if (beat.look) facing = facingTowards(place, beat.look);
    if (!beat.to) continue;
    const distance = Math.hypot(beat.to.x - place.x, beat.to.z - place.z);
    const share = ((time - beat.from) * WALK_SPEED) / distance;
    facing = facingTowards(place, beat.to);
    if (share >= 1) {
      place = beat.to;
      animation = 'idle';
    } else {
      place = {
        x: place.x + (beat.to.x - place.x) * share,
        z: place.z + (beat.to.z - place.z) * share,
      };
      break;
    }
  }
  return { ...place, facing, animation };
}

// --- Zarośnięta polana ------------------------------------------------------

type Obstacle = GroundPoint & {
  id: ObstacleId;
  variant: number;
  scale?: number;
  /** Kiedy postać go usuwa, w sekundach ujęcia `clearing`. */
  cleared?: number;
};

/** Kosa idzie od prawej strony postaci do lewej, czyli w kadrze od lewej. */
const swath = (z: number, start: number, seed: number): Obstacle[] =>
  [-1.2, -0.78, -0.36, 0.06, 0.48].map((x, i) => ({
    id: 'tallGrass',
    variant: (i + seed) % 4,
    x: x + (i % 2) * 0.06,
    z: z - 0.16 * Math.abs(i - 2) + (i % 2) * 0.05,
    scale: 0.7,
    cleared: start + 0.24 + i * 0.09,
  }));

const OBSTACLES: readonly Obstacle[] = [
  { id: 'largeTree', variant: 1, ...TREE, scale: 1.15, cleared: FELL },
  ...swath(MOW_SPOT.z + 0.95, MOW_FIRST, 0),
  ...swath(MOW_NEXT.z + 0.95, MOW_SECOND, 2),
  // Na uprawianym polu: rosną w dwóch pierwszych ujęciach.
  { id: 'smallTree', variant: 0, x: 2.6, z: 0.6, scale: 1.2 },
  { id: 'deadTree', variant: 1, x: -2.9, z: 1.1, scale: 1.1 },
  { id: 'smallTree', variant: 3, x: -3.2, z: 3, scale: 1.25 },
  { id: 'bush', variant: 0, x: -1.5, z: 0.7 },
  { id: 'bush', variant: 2, x: 3, z: 3.2 },
  { id: 'bush', variant: 1, x: 1.6, z: 5.2 },
  { id: 'tallGrass', variant: 1, x: -0.5, z: -0.2 },
  { id: 'tallGrass', variant: 3, x: 1.4, z: 0.2, scale: 0.9 },
  { id: 'tallGrass', variant: 0, x: -2.2, z: 2.1 },
  { id: 'tallGrass', variant: 2, x: -2.2, z: 4.5 },
  { id: 'tallGrass', variant: 1, x: 2.2, z: 4.3 },
  { id: 'tallGrass', variant: 3, x: 3.5, z: 4.6 },
  { id: 'tallGrass', variant: 2, x: 2.3, z: 1.7, scale: 0.9 },
  { id: 'tallGrass', variant: 0, x: -3.4, z: 5.1 },
];

/** Od tylu sekund po cięciu trawy albo upadku drzewa nic już nie leży. */
const TREE_LANDS = 0.85;

function obstaclePose({ id, x, z, scale = 1, cleared }: Obstacle, cue: Cue): Pose | null {
  if (cue.shot !== 'flyover' && cue.shot !== 'clearing') return null;
  const base: Pose = { x, z, scale, rotation: x * 7 + z * 3 };
  if (cue.shot === 'flyover' || cleared === undefined) return base;
  const age = cue.time - cleared;
  if (id === 'tallGrass') {
    if (age < 0) return base;
    return {
      ...base,
      y: 0.12 * Math.sin(Math.PI * progress(age, 0, 0.35)),
      scale: scale * (1 - smooth(progress(age, 0.12, 0.42))),
      tilt: { angle: 1.4 * progress(age, 0, 0.3), towards: 1.2 },
    };
  }
  // Drży po pierwszym uderzeniu, po drugim się przewraca.
  const since = cue.time - (FELL - 1.35);
  const shiver = since > 0 ? 0.07 * Math.exp(-5 * since) * Math.sin(since * 30) : 0;
  const fall = progress(age, 0, TREE_LANDS);
  const bounce = 0.05 * Math.sin(Math.PI * progress(age, TREE_LANDS, TREE_LANDS + 0.25));
  return {
    ...base,
    scale: scale * (1 - smooth(progress(age, 1.15, 1.6))),
    tilt: { angle: shiver + 1.42 * fall ** 2.4 - bounce, towards: 2.2 },
  };
}

// --- Pole -------------------------------------------------------------------

type Bed = GroundPoint & { crop: CropId; order: number };

const FIELD: readonly { crop: CropId; columns: readonly number[]; rows: readonly number[] }[] = [
  { crop: 'grain', columns: [-4, -3, -2, -1], rows: [-1, 0, 1] },
  { crop: 'tomato', columns: [1, 2, 3, 4], rows: [-1, 0, 1] },
  { crop: 'carrot', columns: [-4, -3, -2, -1], rows: [3, 4] },
  { crop: 'potato', columns: [1, 2, 3, 4], rows: [3, 4] },
];

const BEDS: readonly Bed[] = FIELD.flatMap(({ crop, columns, rows }) =>
  rows.flatMap((z) => columns.map((x) => ({ x, z, crop, order: 0 }))),
).map((bed, i) => ({ ...bed, order: createRandom(i + 30).between(0, 1) }));

const SOIL_LEVEL = 0.25;
/** Rośnie z ziemi grządki, a nie spod niej. */
const fromSoil = (bed: Bed, scale: number): Pose => ({
  x: bed.x,
  z: bed.z,
  y: SOIL_LEVEL * (1 - scale),
  scale,
});

const isAt = (a: GroundPoint, b: GroundPoint) => a.x === b.x && a.z === b.z;
/** Te grządki stoją, zanim postać zbuduje nową. */
const OLDER_BEDS: readonly GroundPoint[] = [NEXT_BED, { x: -3, z: 3 }];

function bedPose(bed: Bed, { shot, time }: Cue): Pose | null {
  const pose = { x: bed.x, z: bed.z };
  if (shot === 'growth' || shot === 'harvest') return pose;
  if (shot !== 'sowing') return null;
  if (OLDER_BEDS.some((older) => isAt(older, bed))) return pose;
  if (!isAt(bed, NEW_BED)) return null;
  // Pierwsze uderzenie odsłania ziemię, drugie kończy skrzynię.
  const [first, second] = TILL_HITS;
  const size =
    0.82 * pop(progress(time, first, first + 0.35)) +
    0.18 * pop(progress(time, second, second + 0.4));
  return {
    ...pose,
    y: -0.3 * (1 - size),
    scale: 0.35 + 0.65 * size,
    ...(size <= 0 && { scale: 0 }),
  };
}

function cropScale(bed: Bed, stage: CropStage, { shot, time }: Cue): number {
  if (shot === 'sowing') {
    if (stage !== 'sown') return 0;
    if (isAt(bed, { x: -3, z: 3 })) return 1;
    const landed = isAt(bed, NEW_BED) ? CASTS[0] : isAt(bed, NEXT_BED) ? CASTS[1] : null;
    return landed === null ? 0 : pop(progress(time, landed + 0.4, landed + 0.75));
  }
  if (shot === 'growth') {
    // Fala wzrostu idzie przez pole za kamerą.
    const wave = 0.09 * (bed.x + 3) + 0.25 * bed.order;
    const sprouting = 0.75 + wave;
    const ripening = 2.05 + wave;
    if (stage === 'sown') return 1 - progress(time, sprouting, sprouting + 0.25);
    if (stage === 'growing') {
      const grown = pop(progress(time, sprouting, sprouting + 0.6));
      return (
        grown * (0.8 + 0.2 * progress(time, sprouting, ripening)) * (time < ripening + 0.12 ? 1 : 0)
      );
    }
    return time < ripening ? 0 : 0.55 + 0.45 * pop(progress(time, ripening, ripening + 0.5));
  }
  if (shot === 'harvest' && stage === 'ready') {
    const pick = PICKED.findIndex((place) => isAt(place, bed));
    const at = PICKS[pick];
    return at === undefined ? 1 : 1 - smooth(progress(time, at, at + 0.3));
  }
  return 0;
}

const variantOf = (id: ModelId, index: number) => index % MODELS[id].variants;

export const LIVE_PROPS: readonly LiveProp[] = [
  ...OBSTACLES.map(
    (obstacle): LiveProp => ({
      id: obstacle.id,
      variant: obstacle.variant,
      pose: (cue) => obstaclePose(obstacle, cue),
    }),
  ),
  ...BEDS.flatMap((bed, i): LiveProp[] => [
    { id: 'bed', variant: variantOf('bed', i), pose: (cue) => bedPose(bed, cue) },
    ...CROP_STAGES.map((stage): LiveProp => {
      const id = cropModelId(bed.crop, stage);
      return {
        id,
        variant: variantOf(id, i),
        pose: (cue) => fromSoil(bed, cropScale(bed, stage, cue)),
      };
    }),
  ]),
];

// --- Drobinki ---------------------------------------------------------------

const SNOW = [PALETTE.snow, PALETTE.snowShade] as const;
const GRASS = [PALETTE.dryGrass, PALETTE.dryGrassDark, PALETTE.seedHead] as const;
const SOIL = [PALETTE.soil, PALETTE.soilDark, PALETTE.snow] as const;

/** Woreczek w lewej dłoni postaci, która siedzi przy grządkach. */
const BAG = { x: -0.95, y: 0.62, z: 2.38 };
const HAND = { x: -1.32, y: 0.72, z: 2.42 };

export const BURSTS: readonly Burst[] = [
  ...[FELL - 1.35, FELL].flatMap((time): Burst[] => [
    {
      kind: 'scatter',
      shot: 'clearing',
      time,
      from: { x: TREE.x - 0.1, y: 0.45, z: TREE.z + 0.05 },
      colors: [PALETTE.logEnd, PALETTE.board, PALETTE.bark],
      count: 14,
      size: 0.03,
      radius: 0.06,
      speed: 1.6,
      up: 2,
    },
    {
      // Śnieg strząśnięty z gałęzi.
      kind: 'scatter',
      shot: 'clearing',
      time: time + 0.03,
      from: { x: TREE.x, y: 1.1, z: TREE.z },
      colors: SNOW,
      count: 26,
      size: 0.045,
      radius: 0.42,
      speed: 0.6,
      up: 0.5,
    },
  ]),
  {
    kind: 'scatter',
    shot: 'clearing',
    time: FELL + TREE_LANDS - 0.03,
    from: { x: TREE.x + 0.75, y: 0.1, z: TREE.z - 0.55 },
    colors: SNOW,
    count: 60,
    size: 0.07,
    radius: 0.75,
    speed: 1.7,
    up: 2.1,
  },
  ...OBSTACLES.filter(({ id, cleared }) => id === 'tallGrass' && cleared !== undefined).map(
    ({ x, z, cleared = 0 }): Burst => ({
      kind: 'scatter',
      shot: 'clearing',
      time: cleared,
      from: { x, y: 0.25, z },
      colors: [...GRASS, PALETTE.snow],
      count: 14,
      size: 0.032,
      radius: 0.22,
      speed: 1.2,
      up: 2.2,
    }),
  ),
  ...TILL_HITS.map(
    (time, i): Burst => ({
      kind: 'scatter',
      shot: 'sowing',
      time,
      from: { x: NEW_BED.x, y: 0.12, z: NEW_BED.z - 0.1 },
      colors: i === 0 ? [...SNOW, PALETTE.soil] : SOIL,
      count: 44,
      size: 0.045,
      radius: 0.35,
      speed: 1.3,
      up: 2.3,
    }),
  ),
  ...[NEW_BED, NEXT_BED].map(
    ({ x, z }, i): Burst => ({
      kind: 'throw',
      shot: 'sowing',
      time: CASTS[i] ?? 0,
      from: HAND,
      to: { x, y: SOIL_LEVEL, z },
      colors: [PALETTE.carrotRootLight, PALETTE.grainEar, PALETTE.seedHead],
      count: 26,
      size: 0.022,
      radius: 0.05,
      spread: 0.36,
      arc: 0.22,
      flight: 0.42,
    }),
  ),
  ...PICKED.map(
    ({ x, z }, i): Burst => ({
      kind: 'throw',
      shot: 'harvest',
      time: PICKS[i] ?? 0,
      from: { x, y: 0.4, z },
      to: BAG,
      colors: [PALETTE.carrotRoot, PALETTE.carrotRootLight, PALETTE.carrotRoot, PALETTE.leaf],
      count: 16,
      size: 0.048,
      radius: 0.36,
      spread: 0.03,
      arc: 0.16,
      flight: 0.6,
    }),
  ),
];

// --- Kamera -----------------------------------------------------------------

export const CAMERA: Readonly<Record<ShotId, CameraPath>> = {
  flyover: cameraPath([
    { time: 0, position: [-10.5, 8.6, 20], target: [-1, 1, 1] },
    { time: 1.6, position: [-7.4, 6.4, 18], target: [-0.6, 1.2, 0.6] },
    { time: 3.6, position: [-2.2, 4.2, 15.2], target: [0.2, 1.3, 0.6] },
    { time: 5.6, position: [2.6, 2.9, 11.8], target: [0.5, 1, 1.4] },
  ]),
  clearing: cameraPath([
    { time: 0, position: [2.9, 1.35, 5.2], target: [0.75, 0.75, 2.2] },
    { time: 2.4, position: [2.2, 1.45, 5.9], target: [0.7, 0.7, 2.3] },
    { time: 4.2, position: [1.3, 2, 7.6], target: [-0.1, 0.55, 3.4] },
    { time: 7.6, position: [-0.7, 2.9, 9.4], target: [-0.3, 0.55, 3.4] },
  ]),
  sowing: cameraPath([
    { time: 0, position: [0.6, 1.5, 6], target: [-1, 0.55, 2.6] },
    { time: 3, position: [-0.4, 1.6, 5.8], target: [-1.2, 0.5, 2.6] },
    { time: 6.4, position: [-1.9, 1.9, 5.7], target: [-1.5, 0.45, 2.6] },
  ]),
  growth: cameraPath([
    { time: 0, position: [-3.6, 1.6, 7.4], target: [-1.6, 0.4, 2.8] },
    { time: 2.1, position: [-0.6, 1.9, 7.8], target: [-0.2, 0.4, 2.6] },
    { time: 4.2, position: [2.8, 2.3, 7.8], target: [0.9, 0.4, 2.4] },
  ]),
  harvest: cameraPath([
    { time: 0, position: [0.5, 1.5, 5.9], target: [-1.1, 0.6, 2.6] },
    { time: 1.7, position: [0.6, 2, 7.2], target: [-0.9, 0.6, 2.5] },
    { time: 3.7, position: [0.8, 4.2, 11.4], target: [-0.1, 0.5, 2] },
    { time: 5.8, position: [1.1, 6.6, 15.4], target: [0, 0.5, 1.5] },
  ]),
};
