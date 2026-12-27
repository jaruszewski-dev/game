import { START_MAP_SIZE } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import { mapBounds, tileToWorld } from './grid';
import { buildTerrain, MAX_GROUND_RELIEF, terrainHeight } from './terrain';

const BOUNDS = mapBounds(START_MAP_SIZE);
const mesh = buildTerrain(BOUNDS);

// Rozpakowane raz: wycinanie z tablicy przy każdym punkcie zajmowało sekundy.
const triangles = Array.from({ length: mesh.positions.length / 9 }, (_, i) => {
  const [ax = 0, , az = 0, bx = 0, , bz = 0, cx = 0, , cz = 0] = mesh.positions.subarray(
    i * 9,
    i * 9 + 9,
  );
  return { ax, az, bx, bz, cx, cz };
});

/** Ile trójkątów siatki leży nad punktem ziemi albo pod nim. */
function trianglesAt(px: number, pz: number): number {
  let count = 0;
  for (const { ax, az, bx, bz, cx, cz } of triangles) {
    const ab = (bx - ax) * (pz - az) - (bz - az) * (px - ax);
    const bc = (cx - bx) * (pz - bz) - (cz - bz) * (px - bx);
    const ca = (ax - cx) * (pz - cz) - (az - cz) * (px - cx);
    if ((ab >= 0 && bc >= 0 && ca >= 0) || (ab <= 0 && bc <= 0 && ca <= 0)) count++;
  }
  return count;
}

describe('siatka terenu', () => {
  it('pokrywa środek każdego kafelka mapy startowej dokładnie raz', () => {
    const wrong: string[] = [];
    for (let y = 0; y < START_MAP_SIZE; y++) {
      for (let x = 0; x < START_MAP_SIZE; x++) {
        const point = tileToWorld({ x, y });
        const count = trianglesAt(point.x, point.z);
        if (count !== 1) wrong.push(`(${x}, ${y}): ${count}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('nie ma dziur wzdłuż krawędzi i w rogach mapy', () => {
    for (let i = 0; i <= 2 * START_MAP_SIZE; i++) {
      const along = BOUNDS.minX + i / 2;
      expect(trianglesAt(along, BOUNDS.minZ)).toBeGreaterThan(0);
      expect(trianglesAt(along, BOUNDS.maxZ)).toBeGreaterThan(0);
      expect(trianglesAt(BOUNDS.minX, along)).toBeGreaterThan(0);
      expect(trianglesAt(BOUNDS.maxX, along)).toBeGreaterThan(0);
    }
  });

  it('każdy wierzchołek ma skończoną pozycję, normalną i kolor', () => {
    expect(mesh.positions.length % 9).toBe(0);
    for (const data of [mesh.positions, mesh.normals, mesh.colors]) {
      expect(data.length).toBe(mesh.positions.length);
      expect(data.every(Number.isFinite)).toBe(true);
    }
  });

  it('jest widoczna z góry', () => {
    expect(mesh.normals.every((value, i) => i % 3 !== 1 || value > 0)).toBe(true);
  });

  it('jest identyczna przy każdym budowaniu', () => {
    expect(buildTerrain(BOUNDS)).toEqual(mesh);
  });
});

describe('wysokość śniegu', () => {
  const heights: number[] = [];
  for (let x = BOUNDS.minX; x <= BOUNDS.maxX; x += 0.125) {
    for (let z = BOUNDS.minZ; z <= BOUNDS.maxZ; z += 0.125) {
      heights.push(terrainHeight(x, z, BOUNDS));
    }
  }

  it('na mapie leży między 0 a MAX_GROUND_RELIEF', () => {
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...heights)).toBeLessThanOrEqual(MAX_GROUND_RELIEF);
  });

  it('jest nierówna, ale niska w porównaniu z kafelkiem', () => {
    expect(Math.max(...heights)).toBeGreaterThan(Math.min(...heights));
    expect(MAX_GROUND_RELIEF).toBeLessThan(0.5);
  });

  it('nie zmienia się między wywołaniami', () => {
    expect(terrainHeight(4.3, 21.1, BOUNDS)).toBe(terrainHeight(4.3, 21.1, BOUNDS));
  });
});
