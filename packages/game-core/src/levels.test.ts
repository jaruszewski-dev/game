import { describe, expect, it } from 'vitest';
import {
  createFarmState,
  type FarmState,
  farmStateSchema,
  grantXp,
  levelForXp,
  settleEnergy,
  spendEnergy,
} from './index';

// Progi z docs/specs/04-ekonomia.md, sekcja „Poziomy”: 0, 30, 80, 150, 250 XP łącznie.
const T0 = 1_800_000_000_000;
const NOW = T0 + 50_000;

const farmWith = (xp: number, energyValue: number): FarmState => ({
  ...createFarmState(T0),
  xp,
  energy: { value: energyValue, regenFrom: T0 },
});

describe('levelForXp', () => {
  it.each([
    [0, 1],
    [29, 1],
    [30, 2],
    [79, 2],
    [80, 3],
    [149, 3],
    [150, 4],
    [249, 4],
    [250, 5],
    [10_000, 5],
  ])('%i XP to poziom %i', (xp, level) => {
    expect(levelForXp(xp)).toBe(level);
  });
});

describe('grantXp', () => {
  it('bez awansu dodaje XP i nie rusza reszty stanu', () => {
    const farm = farmWith(10, 4);
    expect(grantXp(farm, 19, NOW)).toEqual({ ...farm, xp: 29 });
  });

  it('awans uzupełnia energię do pełna i nie rusza reszty stanu', () => {
    const farm = farmWith(29, 4);
    expect(grantXp(farm, 1, NOW)).toEqual({
      ...farm,
      xp: 30,
      energy: { value: 20, regenFrom: NOW },
    });
  });

  it('przeskok o dwa poziomy naraz też uzupełnia energię', () => {
    const farm = grantXp(farmWith(0, 0), 80, NOW);
    expect(levelForXp(farm.xp)).toBe(3);
    expect(farm.energy.value).toBe(20);
  });

  it('na ostatnim poziomie XP rośnie dalej, ale energia się nie uzupełnia', () => {
    const farm = farmWith(250, 4);
    expect(grantXp(farm, 500, NOW)).toEqual({ ...farm, xp: 750 });
  });

  it('po awansie odnawianie liczy się od wydania energii, nie od awansu', () => {
    const spentAt = NOW + 100_000;
    const spent = spendEnergy(grantXp(farmWith(29, 0), 1, NOW).energy, 1, spentAt);
    if (!spent) throw new Error('Po awansie energia powinna być pełna');
    expect(spent.value).toBe(19);
    expect(settleEnergy(spent, spentAt + 179_999).value).toBe(19);
    expect(settleEnergy(spent, spentAt + 180_000).value).toBe(20);
  });

  it('wynik awansu jest poprawnym stanem farmy', () => {
    const farm = grantXp(farmWith(29, 4), 1, NOW);
    expect(farmStateSchema.parse(farm)).toEqual(farm);
  });

  it('nie zmienia argumentu', () => {
    const farm = farmWith(29, 4);
    grantXp(farm, 1, NOW);
    expect(farm).toEqual(farmWith(29, 4));
  });
});
