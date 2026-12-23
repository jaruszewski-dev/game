import { START_MAP, START_MAP_SIZE } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import { CAMERA_LIMITS, cameraPosition, clampTarget, DEFAULT_VIEW } from './camera-limits';
import { distanceOutside, mapBounds, tileToWorld } from './grid';
import { terrainHeight } from './terrain';

const BOUNDS = mapBounds(START_MAP_SIZE);
const EXTREMES = [-Infinity, -1e9, -0.51, 0, 16, 31.51, 1e9, Infinity];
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
    for (let x = 0; x < 32; x++) {
      for (let z = 0; z < 32; z++) {
        expect(clampTarget({ x, z }, BOUNDS)).toEqual({ x, z });
      }
    }
  });

  it('po wyjściu za jedną krawędź zachowuje drugą współrzędną', () => {
    expect(clampTarget({ x: 100, z: 12 }, BOUNDS)).toEqual({ x: BOUNDS.maxX, z: 12 });
    expect(clampTarget({ x: 12, z: -100 }, BOUNDS)).toEqual({ x: 12, z: BOUNDS.minZ });
  });
});

describe('zoom i nachylenie', () => {
  const target = { x: 16, z: 16 };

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
    const position = cameraPosition(target, { ...DEFAULT_VIEW, distance });
    expect(distanceTo(target, position)).toBeCloseTo(expected);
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

describe('widok domyślny', () => {
  const start = tileToWorld(START_MAP.start);

  it('celuje w pole startowe, które leży na mapie', () => {
    expect(clampTarget(start, BOUNDS)).toEqual(start);
    expect(distanceTo(start, cameraPosition(start))).toBeCloseTo(DEFAULT_VIEW.distance);
  });

  it('mieści się w limitach, więc sterowanie go nie przestawi', () => {
    expect(DEFAULT_VIEW.distance).toBeGreaterThanOrEqual(CAMERA_LIMITS.minDistance);
    expect(DEFAULT_VIEW.distance).toBeLessThanOrEqual(CAMERA_LIMITS.maxDistance);
    expect(DEFAULT_VIEW.polarAngle).toBeGreaterThanOrEqual(CAMERA_LIMITS.minPolarAngle);
    expect(DEFAULT_VIEW.polarAngle).toBeLessThanOrEqual(CAMERA_LIMITS.maxPolarAngle);
  });
});
