import { START_MAP } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import { applyCommand, type Command, createFarmState, type FarmState } from './index';

// Pola z docs/specs/01-rozgrywka.md, sekcja „Domek gracza i pickup”.
const NOW = 1_800_000_000_000;

type Tile = { x: number; y: number };

const tilesOf = (x: number, y: number, width: number, height: number): Tile[] =>
  Array.from({ length: width * height }, (_, index) => ({
    x: x + (index % width),
    y: y + Math.floor(index / width),
  }));
const BUILDING_TILES = [...tilesOf(0, 15, 3, 3), ...tilesOf(0, 19, 2, 3)];
/** Wolne pola stykające się bokiem z domkiem albo pickupem, z całą przerwą między nimi. */
const NEIGHBOURS = [
  ...tilesOf(0, 14, 3, 1),
  ...tilesOf(3, 15, 1, 3),
  ...tilesOf(0, 18, 3, 1),
  ...tilesOf(2, 19, 1, 3),
  ...tilesOf(0, 22, 2, 1),
];

const farm = (changes: Partial<FarmState> = {}): FarmState => {
  const state = createFarmState(NOW);
  return {
    ...state,
    inventory: { ...state.inventory, seeds: { ...state.inventory.seeds, grain: 5 } },
    ...changes,
  };
};

const commandsOn = (tile: Tile): Command[] => [
  { type: 'clear', ...tile },
  { type: 'till', ...tile },
  { type: 'sow', ...tile, cropId: 'grain' },
  { type: 'harvest', ...tile },
];
const TILL: Command = { type: 'till', x: 2, y: 17 };

const errorOf = (state: FarmState, command: Command) => {
  const result = applyCommand(state, command, NOW);
  return result.ok ? null : result.error;
};

describe('pola domku i pickupa', () => {
  it.each(BUILDING_TILES)('na ($x, $y) żadna czynność nie jest możliwa', (tile) => {
    for (const command of commandsOn(tile)) {
      expect(applyCommand(farm(), command, NOW)).toEqual({ ok: false, error: 'tileBuiltOver' });
    }
  });

  it('odmowa nie zależy od tego, co zapisano na polu', () => {
    const tile = { x: 1, y: 16 };
    for (const objects of [
      [{ id: 1, type: 'obstacle', obstacleId: 'bush', ...tile }],
      [{ id: 1, type: 'bed', ...tile, crop: null }],
      [{ id: 1, type: 'bed', ...tile, crop: { cropId: 'grain', grownAt: NOW } }],
    ] satisfies FarmState['objects'][]) {
      expect(commandsOn(tile).map((command) => errorOf(farm({ objects }), command))).toEqual(
        Array(4).fill('tileBuiltOver'),
      );
    }
  });

  it('na sąsiednich polach czynności działają jak zwykle', () => {
    const occupied = new Set(START_MAP.obstacles.map(({ x, y }) => `${x},${y}`));
    for (const tile of NEIGHBOURS) {
      const type = occupied.has(`${tile.x},${tile.y}`) ? 'clear' : 'till';
      expect({ tile, error: errorOf(farm(), { type, ...tile }) }).toEqual({ tile, error: null });
    }
  });

  it('można budować grządki na wolnych polach wokół startu', () => {
    for (const tile of tilesOf(3, 18, 5, 6)) {
      expect({ tile, error: errorOf(farm(), { type: 'till', ...tile }) }).toEqual({
        tile,
        error: null,
      });
    }
  });
});

describe('kolejność odmów na zajętym polu', () => {
  const queueOf = (...tiles: Tile[]): FarmState['queue'] => ({
    startedAt: NOW,
    nextActionId: tiles.length + 1,
    actions: tiles.map((tile, index) => ({
      id: index + 1,
      energyCost: 1,
      durationMs: 60_000,
      command: { type: 'till', ...tile },
    })),
  });

  it.each<[string, Partial<FarmState>]>([
    ['queueFull', { queue: queueOf({ x: 4, y: 21 }, { x: 5, y: 21 }, { x: 6, y: 21 }) }],
    ['tileBusy', { queue: queueOf({ x: 2, y: 17 }) }],
    ['tileLocked', { objects: [], unlockedAreas: [{ x: 3, y: 0, width: 21, height: 24 }] }],
    ['tileBuiltOver', { energy: { value: 0, regenFrom: NOW } }],
  ])('%s', (error, changes) => {
    expect(errorOf(farm(changes), TILL)).toBe(error);
  });
});
