import type { TilePosition } from '@osada/game-data';

/** Punkt na płaszczyźnie ziemi. Wysokość (`y` w three.js) nie istnieje dla logiki. */
export type GroundPoint = { x: number; z: number };

export type GroundBounds = { minX: number; maxX: number; minZ: number; maxZ: number };

/** Kafelek ma bok 1, a jego środek leży dokładnie w `worldX = x`, `worldZ = y`. */
export function tileToWorld({ x, y }: TilePosition): GroundPoint {
  return { x, z: y };
}

/** Wspólna krawędź należy do kafelka po wschodniej (południowej) stronie. */
export function worldToTile({ x, z }: GroundPoint): TilePosition {
  return { x: Math.floor(x + 0.5), y: Math.floor(z + 0.5) };
}

/** Zewnętrzne krawędzie kwadratowej mapy z kafelkiem `(0, 0)` w północno-zachodnim rogu. */
export function mapBounds(size: number): GroundBounds {
  return { minX: -0.5, maxX: size - 0.5, minZ: -0.5, maxZ: size - 0.5 };
}

/** Odległość od mapy; wewnątrz i na krawędzi 0. */
export function distanceOutside({ x, z }: GroundPoint, bounds: GroundBounds): number {
  const dx = Math.max(bounds.minX - x, 0, x - bounds.maxX);
  const dz = Math.max(bounds.minZ - z, 0, z - bounds.maxZ);
  return Math.hypot(dx, dz);
}
