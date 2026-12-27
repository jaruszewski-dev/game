import { applyCommand, type Command, createFarmState, type FarmState } from '@osada/game-core';
import type { CropId, ObstacleId } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import { tileMenu } from './tile-menu';

const T0 = 1_800_000_000_000;
const SECOND = 1000;
const MINUTE = 60 * SECOND;

const OBSTACLE = { x: 0, y: 0 };
const BED = { x: 1, y: 0 };
const EMPTY = { x: 2, y: 0 };
const PLANT = { x: 3, y: 0 };
const OTHER = [
  { x: 4, y: 0 },
  { x: 5, y: 0 },
  { x: 6, y: 0 },
];

type Setup = {
  obstacleId?: ObstacleId;
  seeds?: Partial<Record<CropId, number>>;
  energy?: number;
  /** Ile brakuje roślinie; 0 to gotowy plon. */
  growsFor?: number;
};

const createFarm = ({
  obstacleId = 'tallGrass',
  seeds = {},
  energy = 20,
  growsFor = 0,
}: Setup = {}): FarmState => {
  const state = createFarmState(T0);
  return {
    ...state,
    energy: { value: energy, regenFrom: T0 },
    nextObjectId: 4,
    objects: [
      { id: 1, type: 'obstacle', obstacleId, ...OBSTACLE },
      { id: 2, type: 'bed', ...BED, crop: null },
      { id: 3, type: 'bed', ...PLANT, crop: { cropId: 'carrot', grownAt: T0 + growsFor } },
    ],
    inventory: { ...state.inventory, seeds: { ...state.inventory.seeds, ...seeds } },
  };
};

const withQueue = (farm: FarmState, commands: Command[]): FarmState =>
  commands.reduce((state, command) => {
    const result = applyCommand(state, command, T0);
    if (!result.ok) throw new Error(result.error);
    return result.state;
  }, farm);

const NOTHING = { options: [], reason: null, growing: null, queued: null };

describe('menu pola', () => {
  // Koszty i czasy z tabeli w docs/specs/01-rozgrywka.md.
  it.each<[ObstacleId, number, number]>([
    ['tallGrass', 1, 2 * MINUTE],
    ['bush', 2, 2.5 * MINUTE],
    ['deadTree', 2, 5 * MINUTE],
    ['smallTree', 4, 10 * MINUTE],
    ['largeTree', 6, 15 * MINUTE],
  ])('przeszkoda %s: tylko oczyszczenie', (obstacleId, energyCost, durationMs) => {
    expect(tileMenu(createFarm({ obstacleId }), OBSTACLE, T0)).toEqual({
      ...NOTHING,
      options: [{ command: { type: 'clear', ...OBSTACLE }, energyCost, durationMs }],
    });
  });

  it('puste pole: tylko grządka', () => {
    expect(tileMenu(createFarm(), EMPTY, T0)).toEqual({
      ...NOTHING,
      options: [{ command: { type: 'till', ...EMPTY }, energyCost: 1, durationMs: 5 * MINUTE }],
    });
  });

  it('pusta grządka: sianie każdego posiadanego nasiona i żadnego innego', () => {
    const farm = createFarm({ seeds: { grain: 2, tomato: 1 } });
    const sow = (cropId: CropId) => ({
      command: { type: 'sow', ...BED, cropId },
      energyCost: 1,
      durationMs: 30 * SECOND,
    });
    expect(tileMenu(farm, BED, T0)).toEqual({
      ...NOTHING,
      options: [sow('grain'), sow('tomato')],
    });
  });

  it('pusta grządka bez nasion: powód zamiast przycisków', () => {
    expect(tileMenu(createFarm(), BED, T0)).toEqual({ ...NOTHING, reason: 'noSeeds' });
  });

  it('gotowy plon: tylko zbiór, także bez energii', () => {
    expect(tileMenu(createFarm({ energy: 0 }), PLANT, T0)).toEqual({
      ...NOTHING,
      options: [{ command: { type: 'harvest', ...PLANT }, energyCost: 0, durationMs: 10 * SECOND }],
    });
  });

  it('rosnąca roślina: pozostały czas, a od chwili dojrzenia zbiór', () => {
    const farm = createFarm({ growsFor: 5 * MINUTE });
    expect(tileMenu(farm, PLANT, T0 + MINUTE)).toEqual({
      ...NOTHING,
      growing: { cropId: 'carrot', remainingMs: 4 * MINUTE },
    });
    expect(tileMenu(farm, PLANT, T0 + 5 * MINUTE)).toMatchObject({
      growing: null,
      options: [{ command: { type: 'harvest' } }],
    });
  });

  it.each([
    ['przeszkoda', OBSTACLE],
    ['puste pole', EMPTY],
    ['grządka', BED],
  ])('za mało energii (%s): powód zamiast przycisków', (_name, tile) => {
    const farm = createFarm({ energy: 0, seeds: { grain: 1, potato: 1 } });
    expect(tileMenu(farm, tile, T0)).toEqual({ ...NOTHING, reason: 'notEnoughEnergy' });
  });

  it('energia liczy się na podaną chwilę, a nie na ostatnie rozliczenie', () => {
    const farm = createFarm({ energy: 0 });
    expect(tileMenu(farm, EMPTY, T0 + 3 * MINUTE).options).toHaveLength(1);
  });

  it('gotowy plon bez miejsca w ekwipunku: powód zamiast zbioru', () => {
    const full = createFarm({ seeds: { grain: 150 } });
    expect(tileMenu(full, PLANT, T0)).toEqual({ ...NOTHING, reason: 'inventoryFull' });
    // Siać można zawsze: to jeden ze sposobów na zwolnienie miejsca.
    expect(tileMenu(full, BED, T0)).toMatchObject({
      reason: null,
      options: [{ command: { type: 'sow', cropId: 'grain' } }],
    });
  });

  it('pełna kolejka: powód zamiast przycisków', () => {
    const farm = withQueue(
      createFarm(),
      OTHER.map((tile) => ({ type: 'till', ...tile })),
    );
    expect(tileMenu(farm, OBSTACLE, T0)).toEqual({ ...NOTHING, reason: 'queueFull' });
  });

  it('pole z czynnością w kolejce: jej stan i godziny zamiast nowych czynności', () => {
    const clear: Command = { type: 'clear', ...OBSTACLE };
    const till: Command = { type: 'till', ...EMPTY };
    const farm = withQueue(createFarm(), [clear, till]);
    expect(tileMenu(farm, OBSTACLE, T0 + SECOND)).toEqual({
      ...NOTHING,
      queued: { command: clear, startsAt: T0, finishesAt: T0 + 2 * MINUTE },
    });
    expect(tileMenu(farm, EMPTY, T0 + SECOND)).toEqual({
      ...NOTHING,
      queued: { command: till, startsAt: T0 + 2 * MINUTE, finishesAt: T0 + 7 * MINUTE },
    });
  });
});
