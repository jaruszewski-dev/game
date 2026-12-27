import { START_MAP_SIZE } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import { CAMERA_LIMITS, cameraPosition, clampTarget } from './camera-limits';
import { distanceOutside, mapBounds } from './grid';
import { terrainHeight } from './terrain';

const BOUNDS = mapBounds(START_MAP_SIZE);
const EXTREMES = [-Infinity, -1e9, -0.51, 0, 12, BOUNDS.maxX + 0.01, 1e9, Infinity];
const TARGETS = EXTREMES.flatMap((x) => EXTREMES.map((z) => ({ x, z })));
const AZIMUTHS = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);

function distanceTo(target: { x: number; z: number }, [x, y, z]: [number, number, number]) {
  return Math.hypot(x - target.x, y, z - target.z);
}

describe('cel kamery', () => {
  it('zostaje na mapie przy dowolnym przesunięciu', () => {
    for (const target of TARGETS) {
      expect(distanceOutside(clampTarget(target, BOUNDS), BOUNDS)).toBe(0);
    }
  });

  it('nie zmienia się, gdy już jest na mapie', () => {
    for (let x = 0; x < START_MAP_SIZE; x++) {
      for (let z = 0; z < START_MAP_SIZE; z++) {
        expect(clampTarget({ x, z }, BOUNDS)).toEqual({ x, z });
      }
    }
  });

  it('po wyjściu za jedną krawędź zachowuje drugą współrzędną', () => {
    expect(clampTarget({ x: 100, z: 12 }, BOUNDS)).toEqual({ x: BOUNDS.maxX, z: 12 });
    expect(clampTarget({ x: 12, z: -100 }, BOUNDS)).toEqual({ x: 12, z: BOUNDS.minZ });
  });
});

describe('zoom i nachylenie podglądów', () => {
  const target = { x: 12, z: 12 };

  it('limity tworzą poprawny zakres powyżej poziomu ziemi', () => {
    expect(CAMERA_LIMITS.minDistance).toBeGreaterThan(0);
    expect(CAMERA_LIMITS.maxDistance).toBeGreaterThan(CAMERA_LIMITS.minDistance);
    expect(CAMERA_LIMITS.minPolarAngle).toBeGreaterThanOrEqual(0);
    expect(CAMERA_LIMITS.maxPolarAngle).toBeGreaterThan(CAMERA_LIMITS.minPolarAngle);
    expect(CAMERA_LIMITS.maxPolarAngle).toBeLessThan(Math.PI / 2);
  });

  it.each([
    [-1e9, CAMERA_LIMITS.minDistance],
    [0, CAMERA_LIMITS.minDistance],
    [20, 20],
    [1e9, CAMERA_LIMITS.maxDistance],
    [Infinity, CAMERA_LIMITS.maxDistance],
  ])('zoom %d daje odległość %d', (distance, expected) => {
    const position = cameraPosition(target, { distance, polarAngle: 1, azimuth: 0 });
    expect(distanceTo(target, position)).toBeCloseTo(expected);
  });

  it('własne limity zastępują zakres zoomu podglądów', () => {
    const limits = { ...CAMERA_LIMITS, minDistance: 14, maxDistance: 68 };
    for (const [distance, expected] of [
      [1, 14],
      [60, 60],
      [1e9, 68],
    ] as const) {
      const position = cameraPosition(target, { distance, polarAngle: 1, azimuth: 0 }, limits);
      expect(distanceTo(target, position)).toBeCloseTo(expected);
    }
  });

  it('kamera nigdy nie schodzi pod teren', () => {
    for (const wanted of TARGETS) {
      const onMap = clampTarget(wanted, BOUNDS);
      for (const distance of [-1e9, 0, 6, 8, 12, 20, 30, 1e9]) {
        for (const polarAngle of [-10, 0, 1, Math.PI / 2, Math.PI, 10]) {
          for (const azimuth of AZIMUTHS) {
            const [x, y, z] = cameraPosition(onMap, { distance, polarAngle, azimuth });
            expect(y).toBeGreaterThan(terrainHeight(x, z, BOUNDS));
          }
        }
      }
    }
  });
});
