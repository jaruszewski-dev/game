import { type FarmState, objectAt, queueSchedule } from '@osada/game-core';
import { START_MAP, type TilePosition } from '@osada/game-data';
import type { WorkAnimation } from './character/animations';
import { WALK_SPEED } from './character/walk-speed';
import { type GroundPoint, tileToWorld } from './scene/grid';
import type { WorkSound } from './sound/sound-ids';

/** Odległość postaci od środka pola, na którym pracuje. */
const STAND_DISTANCE = 0.6;
/** Droga ma zająć najwyżej tyle czasu czynności, żeby było widać samą pracę. */
const WALKING_SHARE = 0.4;
const MAX_PACE = 2.5;

export type Work = {
  /** Ta sama praca przed potwierdzeniem przez serwer i po nim. */
  id: string;
  tile: TilePosition;
  animation: WorkAnimation;
  sound: WorkSound;
  durationMs: number;
};

const distanceBetween = (a: GroundPoint, b: GroundPoint) => Math.hypot(a.x - b.x, a.z - b.z);

function workAnimation(farm: FarmState, type: string, tile: TilePosition): WorkAnimation {
  if (type === 'till') return 'till';
  if (type !== 'clear') return 'sow';
  const object = objectAt(farm, tile);
  return object?.type === 'obstacle' && object.obstacleId === 'tallGrass' ? 'mow' : 'chop';
}

/** Praca postaci to pierwsza czynność z kolejki. */
export function workOf(farm: FarmState): Work | null {
  const [action] = farm.queue.actions;
  if (!action) return null;
  const { type, x, y } = action.command;
  const animation = workAnimation(farm, type, { x, y });
  return {
    id: `${action.id}/${type}/${x}/${y}`,
    tile: { x, y },
    animation,
    sound: type === 'harvest' ? 'harvest' : animation,
    durationMs: action.durationMs,
  };
}

/** Miejsce przy polu od strony, z której przychodzi postać. */
export function standPoint(tile: TilePosition, from: GroundPoint): GroundPoint {
  const center = tileToWorld(tile);
  const distance = distanceBetween(from, center);
  if (distance === 0) return { x: center.x, z: center.z + STAND_DISTANCE };
  const share = STAND_DISTANCE / distance;
  return {
    x: center.x + (from.x - center.x) * share,
    z: center.z + (from.z - center.z) * share,
  };
}

/** Położenie nie jest zapisywane, więc po wczytaniu gry wynika z trwającej czynności. */
export function initialPosition(farm: FarmState): GroundPoint {
  const start = tileToWorld(START_MAP.start);
  const work = workOf(farm);
  return work ? standPoint(work.tile, start) : start;
}

export function walkStep(from: GroundPoint, target: GroundPoint, distance: number): GroundPoint {
  const left = distanceBetween(from, target);
  if (left <= distance) return target;
  const share = distance / left;
  return { x: from.x + (target.x - from.x) * share, z: from.z + (target.z - from.z) * share };
}

/** Ile razy szybciej niż `WALK_SPEED` idzie postać. Tylko wygląd: czas czynności się nie zmienia. */
export function walkPace(tiles: number, durationMs: number): number {
  const pace = tiles / (WALK_SPEED * WALKING_SHARE * (durationMs / 1000));
  return Math.min(Math.max(pace, 1), MAX_PACE);
}

export type ActionProgress = { elapsedMs: number; durationMs: number; remainingMs: number };

/** Postęp trwającej czynności. */
export function actionProgress(farm: FarmState, now: number): ActionProgress | null {
  const [running] = queueSchedule(farm);
  if (!running) return null;
  const durationMs = running.finishesAt - running.startsAt;
  const elapsedMs = Math.min(Math.max(now - running.startsAt, 0), durationMs);
  return { elapsedMs, durationMs, remainingMs: durationMs - elapsedMs };
}
