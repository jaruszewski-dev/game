import { type CommandErrorCode, createFarmState, type FarmState } from '@osada/game-core';
import type { CropId } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import { buyError } from './seed-offer';

const T0 = 1_800_000_000_000;
const MINUTE = 60_000;
const GRASS = { x: 0, y: 0 };
const CROP_IDS: CropId[] = ['grain', 'potato', 'carrot', 'tomato'];

const farmWith = (changes: Partial<FarmState>): FarmState => ({
  ...createFarmState(T0),
  ...changes,
});

const errorsFor = (farm: FarmState, now = T0) =>
  CROP_IDS.map((cropId) => buyError(farm, now, cropId));

const LOCKED = 'levelTooLow';

// Progi, poziomy i ceny z tabel w docs/specs/04-ekonomia.md.
describe('dostępność nasion', () => {
  it.each<[number, number, (CommandErrorCode | null)[]]>([
    [1, 0, [null, LOCKED, LOCKED, LOCKED]],
    [1, 29, [null, LOCKED, LOCKED, LOCKED]],
    [2, 30, [null, null, LOCKED, LOCKED]],
    [2, 79, [null, null, LOCKED, LOCKED]],
    [3, 80, [null, null, null, LOCKED]],
    [3, 149, [null, null, null, LOCKED]],
    [4, 150, [null, null, null, null]],
  ])('poziom %i (%i XP)', (_level, xp, expected) => {
    expect(errorsFor(farmWith({ xp, coins: 1000 }))).toEqual(expected);
  });

  it.each<[CropId, number]>([
    ['grain', 15],
    ['potato', 20],
    ['carrot', 25],
    ['tomato', 30],
  ])('%s: wystarcza dokładnie %i monet, o jedną mniej to za mało', (cropId, price) => {
    const errorWith = (coins: number) => buyError(farmWith({ xp: 150, coins }), T0, cropId);
    expect(errorWith(price)).toBeNull();
    expect(errorWith(price - 1)).toBe('notEnoughCoins');
    expect(errorWith(0)).toBe('notEnoughCoins');
  });

  it('bez monet za niski poziom nadal jest ważniejszym powodem', () => {
    expect(errorsFor(farmWith({ coins: 0 }))).toEqual(['notEnoughCoins', LOCKED, LOCKED, LOCKED]);
  });

  it('brak miejsca dotyczy tylko nasion, których stos nie ma już wolnych sztuk', () => {
    const { inventory } = createFarmState(T0);
    const seeds = { grain: 29, potato: 30, carrot: 0, tomato: 0 };
    const products = { ...inventory.products, grain: 90 };
    const farm = farmWith({ xp: 80, coins: 1000, inventory: { seeds, products } });
    expect(errorsFor(farm)).toEqual([null, 'inventoryFull', 'inventoryFull', LOCKED]);
  });

  it('pełna kolejka nie przeszkadza, a awans liczy się od chwili `now`', () => {
    const farm = farmWith({
      xp: 29,
      queueLimit: 1,
      nextObjectId: 2,
      objects: [{ id: 1, type: 'obstacle', obstacleId: 'tallGrass', ...GRASS }],
      queue: {
        startedAt: T0,
        nextActionId: 2,
        actions: [
          { id: 1, energyCost: 1, durationMs: 2 * MINUTE, command: { type: 'clear', ...GRASS } },
        ],
      },
    });
    expect(errorsFor(farm, T0 + 2 * MINUTE - 1)).toEqual([null, LOCKED, LOCKED, LOCKED]);
    expect(errorsFor(farm, T0 + 2 * MINUTE)).toEqual([null, null, LOCKED, LOCKED]);
  });
});
