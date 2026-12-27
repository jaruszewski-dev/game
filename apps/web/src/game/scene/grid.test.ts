import { START_MAP_SIZE } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import { distanceOutside, mapBounds, tileToWorld, worldToTile } from './grid';

const ALL_TILES = Array.from({ length: START_MAP_SIZE ** 2 }, (_, i) => ({
  x: i % START_MAP_SIZE,
  y: Math.floor(i / START_MAP_SIZE),
}));
const NEAR_EDGE = 0.499;

describe('osie', () => {
  it('worldX = x, worldZ = y', () => {
    expect(tileToWorld({ x: 0, y: 0 })).toEqual({ x: 0, z: 0 });
    expect(tileToWorld({ x: 4, y: 21 })).toEqual({ x: 4, z: 21 });
  });

  it('krok na wschód zwiększa tylko X, a krok na południe tylko Z', () => {
    const from = tileToWorld({ x: 5, y: 9 });
    expect(tileToWorld({ x: 6, y: 9 })).toEqual({ x: from.x + 1, z: from.z });
    expect(tileToWorld({ x: 5, y: 10 })).toEqual({ x: from.x, z: from.z + 1 });
  });

  it('pozycja kafelka nie zawiera wysokości', () => {
    expect(Object.keys(tileToWorld({ x: 3, y: 4 })).sort()).toEqual(['x', 'z']);
  });
});

describe('kafelek <-> świat', () => {
  it('każdy kafelek mapy wraca do siebie', () => {
    expect(ALL_TILES.map((tile) => worldToTile(tileToWorld(tile)))).toEqual(ALL_TILES);
  });

  it('punkty tuż przy krawędziach i rogach należą do swojego kafelka', () => {
    for (const dx of [-NEAR_EDGE, 0, NEAR_EDGE]) {
      for (const dz of [-NEAR_EDGE, 0, NEAR_EDGE]) {
        const tiles = ALL_TILES.map((tile) => {
          const { x, z } = tileToWorld(tile);
          return worldToTile({ x: x + dx, z: z + dz });
        });
        expect(tiles).toEqual(ALL_TILES);
      }
    }
  });

  it('punkt na wspólnej krawędzi należy do jednego z sąsiadów', () => {
    for (let i = 0; i < START_MAP_SIZE - 1; i++) {
      const east = worldToTile({ x: i + 0.5, z: 3 });
      expect([i, i + 1]).toContain(east.x);
      expect(east.y).toBe(3);
      const south = worldToTile({ x: 3, z: i + 0.5 });
      expect([i, i + 1]).toContain(south.y);
      expect(south.x).toBe(3);
    }
  });

  it.each([
    { x: -1, y: 0 },
    { x: 0, y: -1 },
    { x: -17, y: -40 },
  ])('działa dla ujemnych współrzędnych ($x, $y)', (tile) => {
    const { x, z } = tileToWorld(tile);
    expect(worldToTile({ x, z })).toEqual(tile);
    expect(worldToTile({ x: x - NEAR_EDGE, z: z + NEAR_EDGE })).toEqual(tile);
  });
});

describe('granice mapy', () => {
  const bounds = mapBounds(START_MAP_SIZE);

  it('mapa startowa ma 24x24 kafelki', () => {
    expect(bounds.maxX - bounds.minX).toBe(24);
    expect(bounds.maxZ - bounds.minZ).toBe(24);
  });

  it('obejmują całą powierzchnię każdego kafelka', () => {
    for (const tile of ALL_TILES) {
      const { x, z } = tileToWorld(tile);
      expect(distanceOutside({ x: x - NEAR_EDGE, z: z - NEAR_EDGE }, bounds)).toBe(0);
      expect(distanceOutside({ x: x + NEAR_EDGE, z: z + NEAR_EDGE }, bounds)).toBe(0);
    }
  });

  it.each([
    { x: -1, y: 5 },
    { x: 24, y: 5 },
    { x: 5, y: -1 },
    { x: 5, y: 24 },
  ])('nie obejmują sąsiedniego kafelka ($x, $y)', (tile) => {
    expect(distanceOutside(tileToWorld(tile), bounds)).toBeCloseTo(0.5);
  });

  it('za rogiem odległość liczy się po skosie', () => {
    const corner = { x: bounds.maxX + 3, z: bounds.maxZ + 4 };
    expect(distanceOutside(corner, bounds)).toBeCloseTo(5);
  });
});
