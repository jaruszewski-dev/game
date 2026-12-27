import { describe, expect, it } from 'vitest';
import {
  buildingAt,
  type MapObstacle,
  OBSTACLES,
  START,
  START_MAP,
  START_MAP_SIZE,
  startMapSchema,
} from './index';
import { parseMapRows } from './map';

// Kryteria z docs/specs/01-rozgrywka.md, sekcja „Mapa”.
// Osie: x rośnie na wschód, y na południe, (0, 0) to północny zachód.
const EXPECTED_START = { x: 4, y: 21 };

type Position = { x: number; y: number };

const squaredDistance = ({ x, y }: Position) =>
  (x - EXPECTED_START.x) ** 2 + (y - EXPECTED_START.y) ** 2;
const chebyshevDistance = ({ x, y }: Position) =>
  Math.max(Math.abs(x - EXPECTED_START.x), Math.abs(y - EXPECTED_START.y));
const key = ({ x, y }: Position) => `${x},${y}`;

const obstaclesWhere = (predicate: (obstacle: MapObstacle) => boolean): MapObstacle[] =>
  START_MAP.obstacles.filter(predicate);
const near = () => obstaclesWhere((o) => squaredDistance(o) <= 14 ** 2);
const middle = () =>
  obstaclesWhere((o) => squaredDistance(o) > 14 ** 2 && squaredDistance(o) <= 20 ** 2);
const back = () => obstaclesWhere((o) => squaredDistance(o) > 20 ** 2);

const countOf = (obstacles: readonly MapObstacle[], id: MapObstacle['obstacleId']) =>
  obstacles.filter((o) => o.obstacleId === id).length;
const averageEnergy = (obstacles: readonly MapObstacle[]) =>
  obstacles.reduce((sum, o) => sum + OBSTACLES[o.obstacleId].energyCost, 0) / obstacles.length;

describe('START_MAP: kształt', () => {
  it('jest zgodna ze schematem', () => {
    expect(startMapSchema.parse(START_MAP)).toEqual(START_MAP);
  });

  it('wszystkie przeszkody mieszczą się na mapie 24x24', () => {
    expect(START_MAP_SIZE).toBe(24);
    const outside = obstaclesWhere((o) => o.x < 0 || o.x > 23 || o.y < 0 || o.y > 23);
    expect(outside).toEqual([]);
  });

  it('postać startuje na południowym zachodzie, nie na środku', () => {
    expect(START_MAP.start).toEqual(EXPECTED_START);
  });

  // Mapa zatwierdzona na wizualizacji; zmiana tych liczb to zmiana mapy każdego gracza.
  it('to zatwierdzona mapa: liczba przeszkód każdego typu', () => {
    expect(START_MAP.obstacles).toHaveLength(428);
    expect({
      tallGrass: countOf(START_MAP.obstacles, 'tallGrass'),
      bush: countOf(START_MAP.obstacles, 'bush'),
      deadTree: countOf(START_MAP.obstacles, 'deadTree'),
      smallTree: countOf(START_MAP.obstacles, 'smallTree'),
      largeTree: countOf(START_MAP.obstacles, 'largeTree'),
    }).toEqual({ tallGrass: 93, bush: 110, deadTree: 56, smallTree: 98, largeTree: 71 });
  });

  it.each([
    { x: 0, y: 0, obstacleId: 'largeTree' },
    { x: 1, y: 0, obstacleId: 'bush' },
    { x: 0, y: 1, obstacleId: 'tallGrass' },
    { x: 23, y: 0, obstacleId: 'largeTree' },
    { x: 22, y: 0, obstacleId: 'smallTree' },
    { x: 8, y: 9, obstacleId: 'largeTree' },
    { x: 4, y: 10, obstacleId: 'largeTree' },
    { x: 9, y: 20, obstacleId: 'tallGrass' },
    { x: 10, y: 18, obstacleId: 'deadTree' },
    { x: 23, y: 23, obstacleId: 'bush' },
    { x: 22, y: 23, obstacleId: 'largeTree' },
    { x: 0, y: 23, obstacleId: undefined },
    { x: 6, y: 20, obstacleId: undefined },
  ])('to zatwierdzona mapa: na ($x, $y) jest $obstacleId', ({ x, y, obstacleId }) => {
    const found = START_MAP.obstacles.find((o) => o.x === x && o.y === y);
    expect(found?.obstacleId).toBe(obstacleId);
  });
});

describe('START_MAP: domek gracza i pickup', () => {
  const range = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, index) => from + index);
  const tiles = (xs: number[], ys: number[]) => ys.flatMap((y) => xs.map((x) => ({ x, y })));
  const CABIN_TILES = tiles(range(0, 2), range(15, 17));
  const PICKUP_TILES = tiles(range(0, 1), range(19, 21));

  it('domek zajmuje 3x3 pola przy zachodnim brzegu, a pickup 2x3 na południe od niego', () => {
    expect(START_MAP.buildings).toEqual([
      { id: 'playerCabin', x: 0, y: 15, width: 3, height: 3 },
      { id: 'pickup', x: 0, y: 19, width: 2, height: 3 },
    ]);
  });

  it('buildingAt wskazuje dokładnie ich 15 pól, a na każdym innym polu nic', () => {
    const found = tiles(range(-2, 25), range(-2, 25)).flatMap((tile) => {
      const building = buildingAt(tile);
      return building ? [`${building.id} ${key(tile)}`] : [];
    });
    expect(found.sort()).toEqual(
      [
        ...CABIN_TILES.map((tile) => `playerCabin ${key(tile)}`),
        ...PICKUP_TILES.map((tile) => `pickup ${key(tile)}`),
      ].sort(),
    );
  });

  it('na ich polach nie ma przeszkód ani startu', () => {
    const taken = new Set([...CABIN_TILES, ...PICKUP_TILES].map(key));
    expect(obstaclesWhere((o) => taken.has(key(o)))).toEqual([]);
    expect(taken.has(key(START_MAP.start))).toBe(false);
  });

  it('rząd pól pomiędzy nimi jest wolny', () => {
    const gap = new Set(tiles(range(0, 2), [18]).map(key));
    expect(obstaclesWhere((o) => gap.has(key(o)))).toEqual([]);
  });
});

describe('START_MAP: zarośnięcie', () => {
  it('około 3/4 pól jest zarośnięte', () => {
    const share = START_MAP.obstacles.length / 24 ** 2;
    expect(share).toBeGreaterThanOrEqual(0.72);
    expect(share).toBeLessThanOrEqual(0.78);
  });

  it('północny wschód jest zarośnięty co najmniej w 90%', () => {
    const northEast = obstaclesWhere((o) => o.x >= 12 && o.y <= 11);
    expect(northEast.length / 12 ** 2).toBeGreaterThanOrEqual(0.9);
  });

  it('południowy zachód jest zarośnięty najwyżej w 30%', () => {
    const southWest = obstaclesWhere((o) => o.x <= 11 && o.y >= 12);
    expect(southWest.length / 12 ** 2).toBeLessThanOrEqual(0.3);
  });
});

describe('START_MAP: okolica startu', () => {
  it('kwadrat 7x7 wokół startu jest pusty', () => {
    expect(obstaclesWhere((o) => chebyshevDistance(o) <= 3)).toEqual([]);
  });

  it('do 7 pól od startu są różne przeszkody, ale jeszcze bez dużych drzew', () => {
    const close = obstaclesWhere((o) => chebyshevDistance(o) <= 7);
    expect(close.length).toBeGreaterThanOrEqual(6);
    expect(new Set(close.map((o) => o.obstacleId)).size).toBeGreaterThanOrEqual(3);
    expect(countOf(close, 'largeTree')).toBe(0);
  });

  it('energia startowa wystarcza na co najmniej 10 dostępnych przeszkód', () => {
    // Ostrożny wariant: liczą się tylko przeszkody stykające się bokiem
    // z pustym obszarem, do którego da się dojść ze startu.
    const obstacleByPosition = new Map(START_MAP.obstacles.map((o) => [key(o), o]));
    const visited = new Set([key(START_MAP.start)]);
    const queue: Position[] = [START_MAP.start];
    const reachable: MapObstacle[] = [];

    for (const { x, y } of queue) {
      const neighbours = [
        { x: x + 1, y },
        { x: x - 1, y },
        { x, y: y + 1 },
        { x, y: y - 1 },
      ];
      for (const next of neighbours) {
        const inside = next.x >= 0 && next.x < 24 && next.y >= 0 && next.y < 24;
        if (!inside || visited.has(key(next))) continue;
        visited.add(key(next));
        const obstacle = obstacleByPosition.get(key(next));
        if (obstacle) reachable.push(obstacle);
        else queue.push(next);
      }
    }

    const costs = reachable.map((o) => OBSTACLES[o.obstacleId].energyCost).sort((a, b) => a - b);
    let energy = START.energy;
    let cleared = 0;
    for (const cost of costs) {
      if (cost > energy) break;
      energy -= cost;
      cleared += 1;
    }
    expect(cleared).toBeGreaterThanOrEqual(10);
  });
});

describe('START_MAP: rozkład przeszkód', () => {
  it('blisko startu przeważają łatwe przeszkody', () => {
    const obstacles = near();
    const easy = obstacles.filter((o) => OBSTACLES[o.obstacleId].energyCost <= 2);
    expect(easy.length / obstacles.length).toBeGreaterThanOrEqual(0.7);
  });

  it.each(['tallGrass', 'bush', 'smallTree'] as const)('blisko startu występuje %s', (id) => {
    expect(countOf(near(), id)).toBeGreaterThan(0);
  });

  it('duże drzewa blisko startu są pojedyncze', () => {
    const obstacles = near();
    const largeTrees = countOf(obstacles, 'largeTree');
    expect(largeTrees).toBeGreaterThanOrEqual(2);
    expect(largeTrees / obstacles.length).toBeLessThanOrEqual(0.1);
  });

  it('ponad połowa dużych drzew rośnie z tyłu', () => {
    const share = countOf(back(), 'largeTree') / countOf(START_MAP.obstacles, 'largeTree');
    expect(share).toBeGreaterThan(0.5);
  });

  it('średni koszt energii rośnie wraz z odległością od startu', () => {
    expect(averageEnergy(near())).toBeLessThan(averageEnergy(middle()));
    expect(averageEnergy(middle())).toBeLessThan(averageEnergy(back()));
  });

  it('występuje każdy typ przeszkody', () => {
    const used = new Set<string>(START_MAP.obstacles.map((o) => o.obstacleId));
    expect([...used].sort()).toEqual(Object.keys(OBSTACLES).sort());
  });
});

describe('parseMapRows', () => {
  const emptyRow = '.'.repeat(24);
  const gridWith = (changes: Record<number, string>): string[] =>
    Array.from({ length: 24 }, (_, y) => changes[y] ?? emptyRow);

  it('zwraca pustą listę dla samych pustych pól', () => {
    expect(parseMapRows(gridWith({}))).toEqual([]);
  });

  it('wiersz 0 to północ, a kolumna 23 to wschód', () => {
    expect(parseMapRows(gridWith({ 0: `${'.'.repeat(23)}L` }))).toEqual([
      { x: 23, y: 0, obstacleId: 'largeTree' },
    ]);
  });

  it('rozpoznaje całą legendę i zwraca przeszkody wierszami', () => {
    const rows = gridWith({ 2: `gbdsL${'.'.repeat(19)}`, 5: `g${'.'.repeat(23)}` });
    expect(parseMapRows(rows)).toEqual([
      { x: 0, y: 2, obstacleId: 'tallGrass' },
      { x: 1, y: 2, obstacleId: 'bush' },
      { x: 2, y: 2, obstacleId: 'deadTree' },
      { x: 3, y: 2, obstacleId: 'smallTree' },
      { x: 4, y: 2, obstacleId: 'largeTree' },
      { x: 0, y: 5, obstacleId: 'tallGrass' },
    ]);
  });

  it.each([
    ['23 wiersze', gridWith({}).slice(1)],
    ['25 wierszy', [...gridWith({}), emptyRow]],
    ['wiersz o długości 23', gridWith({ 4: '.'.repeat(23) })],
    ['wiersz o długości 25', gridWith({ 4: '.'.repeat(25) })],
    ['nieznany znak', gridWith({ 4: `?${'.'.repeat(23)}` })],
  ])('odrzuca: %s', (_name, rows) => {
    expect(() => parseMapRows(rows)).toThrow(Error);
  });
});

describe('startMapSchema', () => {
  const start = { x: 0, y: 0 };
  const cabin = { id: 'playerCabin', x: 2, y: 3, width: 3, height: 2 };
  const bush = { x: 1, y: 0, obstacleId: 'bush' };

  it.each([
    ['poprawną mapę', { start, buildings: [], obstacles: [bush] }],
    ['ujemne współrzędne', { start, buildings: [], obstacles: [{ ...bush, x: -3, y: -1 }] }],
    ['budynek', { start, buildings: [cabin], obstacles: [bush] }],
    [
      'przeszkody tuż obok budynku',
      {
        start,
        buildings: [cabin],
        obstacles: [
          { ...bush, x: 1, y: 3 },
          { ...bush, x: 5, y: 4 },
          { ...bush, x: 2, y: 2 },
          { ...bush, x: 4, y: 5 },
        ],
      },
    ],
    ['start tuż obok budynku', { start: { x: 5, y: 3 }, buildings: [cabin], obstacles: [] }],
  ])('przyjmuje: %s', (_name, map) => {
    expect(startMapSchema.safeParse(map).success).toBe(true);
  });

  it.each([
    [
      'dwie przeszkody na jednym polu',
      { start, buildings: [], obstacles: [bush, { ...bush, obstacleId: 'deadTree' }] },
    ],
    ['przeszkodę na starcie', { start, buildings: [], obstacles: [{ ...bush, x: 0 }] }],
    ['nieznaną przeszkodę', { start, buildings: [], obstacles: [{ ...bush, obstacleId: 'rock' }] }],
    ['ułamkową współrzędną przeszkody', { start, buildings: [], obstacles: [{ ...bush, x: 1.5 }] }],
    ['ułamkową współrzędną startu', { start: { x: 0.5, y: 0 }, buildings: [], obstacles: [bush] }],
    ['nadmiarowe pole mapy', { start, buildings: [], obstacles: [bush], size: 24 }],
    ['nadmiarowe pole przeszkody', { start, buildings: [], obstacles: [{ ...bush, width: 2 }] }],
    ['mapę bez listy budynków', { start, obstacles: [bush] }],
    [
      'przeszkodę w północno-zachodnim rogu budynku',
      { start, buildings: [cabin], obstacles: [{ ...bush, x: 2, y: 3 }] },
    ],
    [
      'przeszkodę w południowo-wschodnim rogu budynku',
      { start, buildings: [cabin], obstacles: [{ ...bush, x: 4, y: 4 }] },
    ],
    [
      'przeszkodę na drugim budynku',
      {
        start,
        buildings: [cabin, { id: 'pickup', x: 8, y: 8, width: 1, height: 1 }],
        obstacles: [{ ...bush, x: 8, y: 8 }],
      },
    ],
    ['start na budynku', { start: { x: 4, y: 4 }, buildings: [cabin], obstacles: [] }],
    ['nieznany budynek', { start, buildings: [{ ...cabin, id: 'castle' }], obstacles: [] }],
    ['budynek bez szerokości', { start, buildings: [{ ...cabin, width: 0 }], obstacles: [] }],
    ['ułamkowe położenie budynku', { start, buildings: [{ ...cabin, y: 3.5 }], obstacles: [] }],
    ['nadmiarowe pole budynku', { start, buildings: [{ ...cabin, level: 1 }], obstacles: [] }],
  ])('odrzuca: %s', (_name, map) => {
    expect(startMapSchema.safeParse(map).success).toBe(false);
  });
});
