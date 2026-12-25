import { applyCommand, type Command, createFarmState, type FarmState } from '@osada/game-core';
import { type ObstacleId, START_MAP } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import { WALK_SPEED } from './character/animations';
import { actionProgress, initialPosition, standPoint, walkPace, walkStep, workOf } from './worker';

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
