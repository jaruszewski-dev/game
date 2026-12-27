import { type FarmState, objectAt, queueSchedule } from '@osada/game-core';
import { START_MAP, type TilePosition } from '@osada/game-data';
import type { WorkAnimation } from './character/animations';
import { WALK_SPEED } from './character/walk-speed';
import { type GroundBounds, type GroundPoint, tileToWorld } from './scene/grid';
import type { WorkSound } from './sound/sound-ids';

/** Odległość postaci od środka pola, na którym pracuje. */
const STAND_DISTANCE = 0.6;
/** Droga ma zająć najwyżej tyle czasu czynności, żeby było widać samą pracę. */
const WALKING_SHARE = 0.4;
const MAX_PACE = 2.5;
/** Tyle miejsca zostaje między środkiem postaci a ścianą budynku. */
const WALL_CLEARANCE = 0.25;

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

/** Budynki razem z odstępem, w który postać nie wchodzi. */
const WALLS: readonly GroundBounds[] = START_MAP.buildings.map(({ x, y, width, height }) => ({
  minX: x - 0.5 - WALL_CLEARANCE,
  maxX: x + width - 0.5 + WALL_CLEARANCE,
  minZ: y - 0.5 - WALL_CLEARANCE,
  maxZ: y + height - 0.5 + WALL_CLEARANCE,
}));

/** Zakręty drogi. Budynki stoją przy zachodnim brzegu, więc przejść da się tylko od wschodu. */
const CORNERS: readonly GroundPoint[] = WALLS.flatMap(({ maxX, minZ, maxZ }) => [
  { x: maxX, z: minZ },
  { x: maxX, z: maxZ },
]);

/** Przejście po samej krawędzi, od narożnika do narożnika, nie jest wejściem w ścianę. */
const EDGE = 1e-6;

/** Czy odcinek wchodzi w prostokąt: część wspólna przedziałów, w których jest w nim w osi X i Z. */
function entersWall(from: GroundPoint, to: GroundPoint, wall: GroundBounds): boolean {
  let enter = 0;
  let leave = 1;
  for (const [start, end, min, max] of [
    [from.x, to.x, wall.minX + EDGE, wall.maxX - EDGE],
    [from.z, to.z, wall.minZ + EDGE, wall.maxZ - EDGE],
  ] as const) {
    if (start === end) {
      if (start <= min || start >= max) return false;
      continue;
    }
    const first = (min - start) / (end - start);
    const second = (max - start) / (end - start);
    enter = Math.max(enter, Math.min(first, second));
    leave = Math.min(leave, Math.max(first, second));
  }
  return enter < leave;
}

const isClear = (from: GroundPoint, to: GroundPoint) =>
  !WALLS.some((wall) => entersWall(from, to, wall));

export const routeLength = (from: GroundPoint, route: readonly GroundPoint[]): number =>
  route.reduce((sum, point, index) => sum + distanceBetween(route[index - 1] ?? from, point), 0);

/** Zakręty najkrótszej drogi do celu; `null`, gdy żadnej nie ma. */
function turnsTo(
  goal: GroundPoint,
  from: GroundPoint,
  corners: readonly GroundPoint[],
): GroundPoint[] | null {
  if (isClear(from, goal)) return [];
  let best: GroundPoint[] | null = null;
  let shortest = Number.POSITIVE_INFINITY;
  for (const corner of corners) {
    if (!isClear(from, corner)) continue;
    const others = corners.filter((other) => other !== corner);
    const rest = turnsTo(goal, corner, others);
    if (!rest) continue;
    const turns = [corner, ...rest];
    const length = routeLength(from, [...turns, goal]);
    if (length < shortest) [best, shortest] = [turns, length];
  }
  return best;
}

/** Punkty, przez które postać idzie do pola, naokoło budynków. W ostatnim staje. */
export function routeToTile(tile: TilePosition, from: GroundPoint): GroundPoint[] {
  const turns = turnsTo(tileToWorld(tile), from, CORNERS) ?? [];
  const last = turns.at(-1) ?? from;
  const stand = standPoint(tile, last);
  // Kto stoi już na polu, odsuwa się od jego środka, a tam może być ściana.
  return [...turns, isClear(last, stand) ? stand : last];
}

/** Położenie nie jest zapisywane, więc po wczytaniu gry wynika z trwającej czynności. */
export function initialPosition(farm: FarmState): GroundPoint {
  const start = tileToWorld(START_MAP.start);
  const work = workOf(farm);
  return (work && routeToTile(work.tile, start).at(-1)) ?? start;
}

export function walkStep(from: GroundPoint, target: GroundPoint, distance: number): GroundPoint {
  const left = distanceBetween(from, target);
  if (left <= distance) return target;
  const share = distance / left;
  return { x: from.x + (target.x - from.x) * share, z: from.z + (target.z - from.z) * share };
}

/** Przesuwa po drodze o podaną odległość; `route` to punkty, które zostały do przejścia. */
export function followRoute(
  from: GroundPoint,
  route: readonly GroundPoint[],
  distance: number,
): { place: GroundPoint; route: readonly GroundPoint[] } {
  const [next, ...rest] = route;
  if (!next) return { place: from, route };
  const left = distance - distanceBetween(from, next);
  if (left < 0) return { place: walkStep(from, next, distance), route };
  return followRoute(next, rest, left);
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
