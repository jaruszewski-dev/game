import { describe, expect, it } from 'vitest';
import {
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
const EXPECTED_START = { x: 7, y: 24 };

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
  obstaclesWhere((o) => squaredDistance(o) > 14 ** 2 && squaredDistance(o) <= 22 ** 2);
const back = () => obstaclesWhere((o) => squaredDistance(o) > 22 ** 2);

const countOf = (obstacles: readonly MapObstacle[], id: MapObstacle['obstacleId']) =>
  obstacles.filter((o) => o.obstacleId === id).length;
const averageEnergy = (obstacles: readonly MapObstacle[]) =>
  obstacles.reduce((sum, o) => sum + OBSTACLES[o.obstacleId].energyCost, 0) / obstacles.length;

describe('START_MAP: kształt', () => {
  it('jest zgodna ze schematem', () => {
    expect(startMapSchema.parse(START_MAP)).toEqual(START_MAP);
  });

  it('wszystkie przeszkody mieszczą się na mapie 32x32', () => {
    expect(START_MAP_SIZE).toBe(32);
    const outside = obstaclesWhere((o) => o.x < 0 || o.x > 31 || o.y < 0 || o.y > 31);
    expect(outside).toEqual([]);
  });

  it('postać startuje na południowym zachodzie, nie na środku', () => {
    expect(START_MAP.start).toEqual(EXPECTED_START);
  });
});

describe('START_MAP: zarośnięcie', () => {
  it('około 3/4 pól jest zarośnięte', () => {
    const share = START_MAP.obstacles.length / 32 ** 2;
    expect(share).toBeGreaterThanOrEqual(0.72);
    expect(share).toBeLessThanOrEqual(0.78);
  });

  it('północny wschód jest zarośnięty co najmniej w 90%', () => {
    const northEast = obstaclesWhere((o) => o.x >= 16 && o.y <= 15);
    expect(northEast.length / 16 ** 2).toBeGreaterThanOrEqual(0.9);
  });

  it('południowy zachód jest zarośnięty najwyżej w 30%', () => {
    const southWest = obstaclesWhere((o) => o.x <= 15 && o.y >= 16);
    expect(southWest.length / 16 ** 2).toBeLessThanOrEqual(0.3);
  });
});

describe('START_MAP: okolica startu', () => {
  it('kwadrat 7x7 wokół startu jest pusty', () => {
    expect(obstaclesWhere((o) => chebyshevDistance(o) <= 3)).toEqual([]);
  });

  it('do 7 pól od startu są różne przeszkody, w tym pojedyncze duże drzewa', () => {
    const close = obstaclesWhere((o) => chebyshevDistance(o) <= 7);
    expect(close.length).toBeGreaterThanOrEqual(10);
    expect(countOf(close, 'largeTree')).toBeGreaterThanOrEqual(2);
    expect(countOf(close, 'largeTree')).toBeLessThanOrEqual(4);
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
        const inside = next.x >= 0 && next.x < 32 && next.y >= 0 && next.y < 32;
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
  const emptyRow = '.'.repeat(32);
  const gridWith = (changes: Record<number, string>): string[] =>
    Array.from({ length: 32 }, (_, y) => changes[y] ?? emptyRow);

  it('zwraca pustą listę dla samych pustych pól', () => {
    expect(parseMapRows(gridWith({}))).toEqual([]);
  });

  it('wiersz 0 to północ, a kolumna 31 to wschód', () => {
    expect(parseMapRows(gridWith({ 0: `${'.'.repeat(31)}L` }))).toEqual([
      { x: 31, y: 0, obstacleId: 'largeTree' },
    ]);
  });

  it('rozpoznaje całą legendę i zwraca przeszkody wierszami', () => {
    const rows = gridWith({ 2: `gbdsL${'.'.repeat(27)}`, 5: `g${'.'.repeat(31)}` });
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
    ['31 wierszy', gridWith({}).slice(1)],
    ['33 wiersze', [...gridWith({}), emptyRow]],
    ['wiersz o długości 31', gridWith({ 4: '.'.repeat(31) })],
    ['wiersz o długości 33', gridWith({ 4: '.'.repeat(33) })],
    ['nieznany znak', gridWith({ 4: `?${'.'.repeat(31)}` })],
  ])('odrzuca: %s', (_name, rows) => {
    expect(() => parseMapRows(rows)).toThrow(Error);
  });
});

describe('startMapSchema', () => {
  const start = { x: 0, y: 0 };
  const bush = { x: 1, y: 0, obstacleId: 'bush' };

  it.each([
    ['poprawną mapę', { start, obstacles: [bush] }],
    ['ujemne współrzędne', { start, obstacles: [{ ...bush, x: -3, y: -1 }] }],
  ])('przyjmuje: %s', (_name, map) => {
    expect(startMapSchema.safeParse(map).success).toBe(true);
  });

  it.each([
    [
      'dwie przeszkody na jednym polu',
      { start, obstacles: [bush, { ...bush, obstacleId: 'deadTree' }] },
    ],
    ['przeszkodę na starcie', { start, obstacles: [{ ...bush, x: 0 }] }],
    ['nieznaną przeszkodę', { start, obstacles: [{ ...bush, obstacleId: 'rock' }] }],
    ['ułamkową współrzędną przeszkody', { start, obstacles: [{ ...bush, x: 1.5 }] }],
    ['ułamkową współrzędną startu', { start: { x: 0.5, y: 0 }, obstacles: [bush] }],
    ['nadmiarowe pole mapy', { start, obstacles: [bush], size: 32 }],
    ['nadmiarowe pole przeszkody', { start, obstacles: [{ ...bush, width: 2 }] }],
  ])('odrzuca: %s', (_name, map) => {
    expect(startMapSchema.safeParse(map).success).toBe(false);
  });
});
