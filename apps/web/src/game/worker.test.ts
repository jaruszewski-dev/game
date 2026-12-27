import { applyCommand, type Command, createFarmState, type FarmState } from '@osada/game-core';
import { type ObstacleId, START_MAP } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import { WALK_SPEED } from './character/animations';
import type { GroundPoint } from './scene/grid';
import {
  actionProgress,
  followRoute,
  initialPosition,
  routeToTile,
  standPoint,
  walkPace,
  walkStep,
  workOf,
} from './worker';

const T0 = 1_800_000_000_000;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const STAND = 0.6;

const OBSTACLE = { x: 10, y: 20 };
const BED = { x: 11, y: 20 };
const RIPE = { x: 12, y: 20 };
const EMPTY = { x: 13, y: 20 };

const createFarm = (obstacleId: ObstacleId = 'tallGrass'): FarmState => {
  const state = createFarmState(T0);
  return {
    ...state,
    nextObjectId: 4,
    objects: [
      { id: 1, type: 'obstacle', obstacleId, ...OBSTACLE },
      { id: 2, type: 'bed', ...BED, crop: null },
      { id: 3, type: 'bed', ...RIPE, crop: { cropId: 'grain', grownAt: T0 } },
    ],
    inventory: { ...state.inventory, seeds: { ...state.inventory.seeds, grain: 1 } },
  };
};

const run = (farm: FarmState, command: Command, now = T0): FarmState => {
  const result = applyCommand(farm, command, now);
  if (!result.ok) throw new Error(result.error);
  return result.state;
};

const CLEAR: Command = { type: 'clear', ...OBSTACLE };
const TILL: Command = { type: 'till', ...EMPTY };

const distance = (a: { x: number; z: number }, b: { x: number; z: number }) =>
  Math.hypot(a.x - b.x, a.z - b.z);

describe('praca postaci', () => {
  it('bez czynności nie ma pracy', () => {
    expect(workOf(createFarm())).toBeNull();
  });

  it.each<[ObstacleId, string]>([
    ['tallGrass', 'mow'],
    ['bush', 'chop'],
    ['deadTree', 'chop'],
    ['smallTree', 'chop'],
    ['largeTree', 'chop'],
  ])('oczyszczanie %s to animacja %s', (obstacleId, animation) => {
    expect(workOf(run(createFarm(obstacleId), CLEAR))).toMatchObject({
      tile: OBSTACLE,
      animation,
      sound: animation,
    });
  });

  it.each<[string, Command, { x: number; y: number }, string, string]>([
    ['grządka', TILL, EMPTY, 'till', 'till'],
    ['sianie', { type: 'sow', ...BED, cropId: 'grain' }, BED, 'sow', 'sow'],
    ['zbiór', { type: 'harvest', ...RIPE }, RIPE, 'sow', 'harvest'],
  ])('%s: pole, animacja i dźwięk', (_name, command, tile, animation, sound) => {
    expect(workOf(run(createFarm(), command))).toMatchObject({ tile, animation, sound });
  });

  it('dotyczy pierwszej czynności z kolejki, a kolejna jest nową pracą', () => {
    const both = run(run(createFarm(), CLEAR), TILL);
    const onlyTill = run(both, { type: 'cancelAction', actionId: 1 });
    expect(workOf(both)?.tile).toEqual(OBSTACLE);
    expect(workOf(onlyTill)?.tile).toEqual(EMPTY);
    expect(workOf(onlyTill)?.id).not.toBe(workOf(both)?.id);
  });

  it('potwierdzenie z serwera jej nie zmienia, więc droga nie zaczyna się od nowa', () => {
    const predicted = run(createFarm(), CLEAR, T0);
    const confirmed = run(createFarm(), CLEAR, T0 + 300);
    expect(workOf(confirmed)).toEqual(workOf(predicted));
  });
});

describe('miejsce przy polu', () => {
  const center = { x: OBSTACLE.x, z: OBSTACLE.y };

  it.each([
    ['północy', { x: 10, z: 5 }, { x: 10, z: 20 - STAND }],
    ['południa', { x: 10, z: 30 }, { x: 10, z: 20 + STAND }],
    ['zachodu', { x: 2, z: 20 }, { x: 10 - STAND, z: 20 }],
    ['wschodu', { x: 25, z: 20 }, { x: 10 + STAND, z: 20 }],
    // Trójkąt 3-4-5.
    ['skosu', { x: 13, z: 24 }, { x: 10 + STAND * 0.6, z: 20 + STAND * 0.8 }],
  ])('od strony %s, 0,6 od środka', (_name, from, expected) => {
    const point = standPoint(OBSTACLE, from);
    expect(point.x).toBeCloseTo(expected.x, 6);
    expect(point.z).toBeCloseTo(expected.z, 6);
  });

  it('gdy stoi dokładnie na środku pola, wybiera południe', () => {
    const point = standPoint(OBSTACLE, center);
    expect(point.x).toBeCloseTo(center.x, 6);
    expect(point.z).toBeCloseTo(center.z + STAND, 6);
  });

  it('gdy już stoi przy polu, zostaje na miejscu', () => {
    const here = standPoint(OBSTACLE, { x: 13, z: 24 });
    expect(distance(standPoint(OBSTACLE, here), here)).toBeCloseTo(0, 6);
  });
});

describe('położenie po wczytaniu gry', () => {
  const start = { x: START_MAP.start.x, z: START_MAP.start.y };

  it('bez czynności: pole startowe', () => {
    expect(initialPosition(createFarm())).toEqual(start);
  });

  it('w trakcie czynności: od razu przy polu, od strony startu', () => {
    const position = initialPosition(run(createFarm(), CLEAR));
    const expected = standPoint(OBSTACLE, start);
    expect(distance(position, expected)).toBeCloseTo(0, 6);
  });
});

describe('krok', () => {
  const from = { x: 1, z: 2 };
  const target = { x: 4, z: 6 };

  it('idzie prosto do celu o podaną odległość', () => {
    const step = walkStep(from, target, 2.5);
    expect(step.x).toBeCloseTo(2.5, 6);
    expect(step.z).toBeCloseTo(4, 6);
  });

  it('nie przechodzi za cel, nawet po długiej przerwie między klatkami', () => {
    expect(walkStep(from, target, 5)).toEqual(target);
    expect(walkStep(from, target, 1000)).toEqual(target);
    expect(walkStep(target, target, 1)).toEqual(target);
  });

  it('bez upływu czasu stoi', () => {
    expect(walkStep(from, target, 0)).toEqual(from);
  });
});

/** Ściany budynków na ziemi; pole o środku (x, y) sięga pół kafelka w każdą stronę. */
const WALLS = [
  { name: 'domek', minX: -0.5, maxX: 2.5, minZ: 14.5, maxZ: 17.5 },
  { name: 'pickup', minX: -0.5, maxX: 1.5, minZ: 18.5, maxZ: 21.5 },
];
/** Postać ma szerokość, więc jej środek nie może iść po samej ścianie. */
const CLEARANCE = 0.2;

/** Budynek, w który wchodzi odcinek (z zapasem na szerokość postaci). */
function wallCrossed(a: GroundPoint, b: GroundPoint): string | undefined {
  return WALLS.find((wall) => {
    let enter = 0;
    let leave = 1;
    for (const [from, to, min, max] of [
      [a.x, b.x, wall.minX - CLEARANCE, wall.maxX + CLEARANCE],
      [a.z, b.z, wall.minZ - CLEARANCE, wall.maxZ + CLEARANCE],
    ] as const) {
      if (from === to) {
        if (from <= min || from >= max) return false;
        continue;
      }
      const [first, second] = [(min - from) / (to - from), (max - from) / (to - from)];
      enter = Math.max(enter, Math.min(first, second));
      leave = Math.min(leave, Math.max(first, second));
    }
    return enter < leave;
  })?.name;
}

const crossedOn = (from: GroundPoint, route: readonly GroundPoint[]) =>
  route.flatMap((point, index) => wallCrossed(route[index - 1] ?? from, point) ?? []);
const lengthOf = (from: GroundPoint, route: readonly GroundPoint[]) =>
  route.reduce((sum, point, index) => sum + distance(route[index - 1] ?? from, point), 0);
const endOf = (route: readonly GroundPoint[]): GroundPoint => {
  const end = route.at(-1);
  if (!end) throw new Error('Pusta droga');
  return end;
};

const FREE_TILES = Array.from({ length: 24 ** 2 }, (_, index) => ({
  x: index % 24,
  y: Math.floor(index / 24),
})).filter(({ x, y }) => !(x <= 2 && y >= 15 && y <= 17) && !(x <= 1 && y >= 19 && y <= 21));
const START_POINT = { x: 4, z: 21 };

describe('droga obok domku i pickupa', () => {
  it('bez przeszkody po drodze idzie prosto, jak dotąd', () => {
    for (const [tile, from] of [
      [OBSTACLE, START_POINT],
      [{ x: 3, y: 16 }, START_POINT],
      [
        { x: 1, y: 18 },
        { x: 8, z: 18 },
      ],
      [
        { x: 0, y: 3 },
        { x: 0, z: 13 },
      ],
    ] as const) {
      const route = routeToTile(tile, from);
      expect(route).toHaveLength(1);
      expect(distance(endOf(route), standPoint(tile, from))).toBeCloseTo(0, 6);
    }
  });

  it('ze startu dochodzi do każdego wolnego pola, nie wchodząc w budynki', () => {
    const wrong = FREE_TILES.flatMap((tile) => {
      const route = routeToTile(tile, START_POINT);
      const crossed = crossedOn(START_POINT, route);
      const gap = distance(endOf(route), { x: tile.x, z: tile.y });
      return crossed.length > 0 || gap > 1 ? [{ tile, crossed, gap }] : [];
    });
    expect(FREE_TILES).toHaveLength(576 - 15);
    expect(wrong).toEqual([]);
  });

  it('z miejsca pracy przy każdym polu dochodzi do każdego innego', () => {
    // Pola wokół budynków w komplecie, a z reszty mapy co piąte.
    const tiles = FREE_TILES.filter(
      ({ x, y }) => (x <= 4 && y >= 12) || (x % 5 === 0 && y % 5 === 0),
    );
    const wrong = tiles.flatMap((first) => {
      const from = endOf(routeToTile(first, START_POINT));
      return tiles.flatMap((second) => {
        const route = routeToTile(second, from);
        const crossed = crossedOn(from, route);
        const gap = distance(endOf(route), { x: second.x, z: second.y });
        return crossed.length > 0 || gap > 1 ? [{ first, second, crossed, gap }] : [];
      });
    });
    expect(tiles.length).toBeGreaterThan(50);
    expect(wrong).toEqual([]);
  });

  it('nie cofa się w ścianę, gdy stoi już na polu albo tuż przy nim', () => {
    // Odejście na 0,6 od środka pola potrafi wypaść w budynku obok.
    const wrong = FREE_TILES.filter(({ x, y }) => x <= 3 && y >= 13).flatMap((tile) =>
      [-0.25, 0, 0.25].flatMap((dx) =>
        [-0.25, 0, 0.25].flatMap((dz) => {
          const from = { x: tile.x + dx, z: tile.y + dz };
          const route = routeToTile(tile, from);
          const crossed = crossedOn(from, route);
          return crossed.length > 0 ? [{ tile, from, crossed }] : [];
        }),
      ),
    );
    expect(wrong).toEqual([]);
  });

  it.each([
    // Naokoło domku: bok 3 pola plus dojścia z obu stron.
    ['zza domku w przerwę', { x: 0, z: 13.4 }, { x: 0, y: 18 }, 9],
    ['z przerwy pod pickupa', { x: 0, z: 18 }, { x: 0, y: 22 }, 7],
    ['zza domku pod pickupa', { x: 0, z: 13.4 }, { x: 0, y: 22 }, 13],
  ])('%s idzie naokoło, ale bez nadkładania drogi', (_name, from, tile, limit) => {
    const route = routeToTile(tile, from);
    expect(crossedOn(from, route)).toEqual([]);
    expect(route.length).toBeGreaterThan(1);
    expect(lengthOf(from, route)).toBeLessThan(limit);
  });

  it('po wczytaniu gry nigdy nie stoi w budynku, a tam, dokąd by doszła ze startu', () => {
    const wrong = FREE_TILES.filter((tile) => {
      const base = createFarm();
      const place = initialPosition({
        ...base,
        queue: {
          startedAt: T0,
          nextActionId: 2,
          actions: [
            { id: 1, energyCost: 1, durationMs: MINUTE, command: { type: 'till', ...tile } },
          ],
        },
      });
      const end = endOf(routeToTile(tile, START_POINT));
      return wallCrossed(place, place) !== undefined || distance(place, end) > 1e-6;
    });
    expect(wrong).toEqual([]);
  });
});

describe('krok po drodze z zakrętami', () => {
  const from = { x: 0, z: 0 };
  const route = [
    { x: 3, z: 0 },
    { x: 3, z: 4 },
    { x: 1, z: 4 },
  ];

  it.each([
    ['przed zakrętem', 2, { x: 2, z: 0 }, route],
    ['za zakrętem, bez ścinania rogu', 5, { x: 3, z: 2 }, route.slice(1)],
    ['przez dwa zakręty w jednej klatce', 8, { x: 2, z: 4 }, route.slice(2)],
  ])('%s', (_name, step, place, left) => {
    const next = followRoute(from, route, step);
    expect(next.place.x).toBeCloseTo(place.x, 6);
    expect(next.place.z).toBeCloseTo(place.z, 6);
    expect(next.route).toEqual(left);
  });

  it('kończy na ostatnim punkcie, nawet po długiej przerwie między klatkami', () => {
    for (const step of [9.001, 1000]) {
      expect(followRoute(from, route, step)).toEqual({ place: { x: 1, z: 4 }, route: [] });
    }
  });

  it('bez upływu czasu i bez drogi stoi', () => {
    expect(followRoute(from, route, 0)).toEqual({ place: from, route });
    expect(followRoute(from, [], 5)).toEqual({ place: from, route: [] });
  });

  it('nie zmienia podanej drogi', () => {
    const frozen = Object.freeze(route.map((point) => Object.freeze({ ...point })));
    expect(() => followRoute(from, frozen, 5)).not.toThrow();
    expect(frozen).toEqual(route);
  });

  it.each([0.05, 0.7, 3])('klatka po klatce co %f pola omija domek i pickupa', (step) => {
    const begin = { x: 0, z: 13.4 };
    const tile = { x: 0, y: 22 };
    let place: GroundPoint = begin;
    let left: readonly GroundPoint[] = routeToTile(tile, begin);
    const end = endOf(left);
    const inside: GroundPoint[] = [];
    for (let frame = 0; left.length > 0 && frame < 1000; frame++) {
      ({ place, route: left } = followRoute(place, left, step));
      if (wallCrossed(place, place)) inside.push(place);
    }
    expect(inside).toEqual([]);
    expect(place).toEqual(end);
  });
});

describe('tempo marszu', () => {
  /** Część czasu czynności, którą zajmie droga. */
  const walkingShare = (tiles: number, durationMs: number) =>
    tiles / (WALK_SPEED * walkPace(tiles, durationMs)) / (durationMs / SECOND);

  it('blisko idzie normalnie', () => {
    expect(walkPace(3, 10 * SECOND)).toBe(1);
    expect(walkPace(30, 2 * MINUTE)).toBe(1);
    expect(walkPace(0, 10 * SECOND)).toBe(1);
  });

  it('dalej przyspiesza tak, żeby droga zajęła około 40% czynności', () => {
    const share = walkingShare(8, 10 * SECOND);
    expect(walkPace(8, 10 * SECOND)).toBeGreaterThan(1);
    expect(share).toBeGreaterThan(0.35);
    expect(share).toBeLessThan(0.45);
  });

  it('najwyżej około 2,5 raza', () => {
    const fastest = walkPace(40, 10 * SECOND);
    expect(fastest).toBeGreaterThan(2.25);
    expect(fastest).toBeLessThan(2.75);
    expect(walkPace(1000, 10 * SECOND)).toBe(fastest);
  });
});

describe('postęp czynności', () => {
  const farm = run(run(createFarm(), CLEAR), TILL);

  it('bez czynności go nie ma', () => {
    expect(actionProgress(createFarm(), T0)).toBeNull();
  });

  it('po wczytaniu w połowie liczy się od początku czynności', () => {
    expect(actionProgress(farm, T0 + 30 * SECOND)).toEqual({
      elapsedMs: 30 * SECOND,
      durationMs: 2 * MINUTE,
      remainingMs: 90 * SECOND,
    });
  });

  it('zegar gracza przed początkiem albo po końcu nie wychodzi poza zakres', () => {
    expect(actionProgress(farm, T0 - 5 * SECOND)).toMatchObject({
      elapsedMs: 0,
      remainingMs: 2 * MINUTE,
    });
    expect(actionProgress(farm, T0 + 2 * MINUTE + SECOND)).toMatchObject({
      elapsedMs: 2 * MINUTE,
      remainingMs: 0,
    });
  });
});
