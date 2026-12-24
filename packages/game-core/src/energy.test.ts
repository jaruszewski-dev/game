import { describe, expect, it } from 'vitest';
import {
  type EnergyState,
  energyStateSchema,
  nextEnergyAt,
  refundEnergy,
  settleEnergy,
  spendEnergy,
} from './index';

// Liczby z docs/specs/04-ekonomia.md, sekcja „Energia”: 1 energia co 3 minuty, maksimum 20.
const T0 = 1_800_000_000_000;
const INTERVAL = 180_000;
const HOUR = 3_600_000;

const energy = (value: number, regenFrom = T0): EnergyState => ({ value, regenFrom });

const spend = (state: EnergyState, amount: number, now: number): EnergyState => {
  const result = spendEnergy(state, amount, now);
  if (!result) throw new Error('Oczekiwano udanego wydania energii');
  return result;
};

describe('settleEnergy', () => {
  it.each([
    { elapsed: 0, value: 10 },
    { elapsed: 179_999, value: 10 },
    { elapsed: 180_000, value: 11 },
    { elapsed: 359_999, value: 11 },
    { elapsed: 360_000, value: 12 },
    { elapsed: 10 * INTERVAL, value: 20 },
    { elapsed: 24 * HOUR, value: 20 },
  ])('od 10 energii po $elapsed ms jest $value', ({ elapsed, value }) => {
    expect(settleEnergy(energy(10), T0 + elapsed).value).toBe(value);
  });

  it('od zera do pełna mija równo godzina', () => {
    expect(settleEnergy(energy(0), T0 + HOUR - 1).value).toBe(19);
    expect(settleEnergy(energy(0), T0 + HOUR).value).toBe(20);
  });

  it('odczyt co sekundę daje to samo co jeden odczyt na końcu', () => {
    const elapsedSeconds = 1000;
    let state = energy(10);
    for (let second = 1; second <= elapsedSeconds; second++) {
      state = settleEnergy(state, T0 + second * 1000);
    }
    expect(state).toEqual(settleEnergy(energy(10), T0 + elapsedSeconds * 1000));
    expect(state.value).toBe(15);
  });

  it('cofnięty zegar niczego nie dodaje ani nie odbiera', () => {
    expect(settleEnergy(energy(10), T0 - HOUR)).toEqual(energy(10));
  });

  it('nie zmienia argumentu', () => {
    const input = energy(10);
    settleEnergy(input, T0 + HOUR);
    expect(input).toEqual(energy(10));
  });
});

describe('spendEnergy', () => {
  it('po godzinie z pełną energią odnawianie liczy się dopiero od wydania', () => {
    const spentAt = T0 + HOUR;
    const state = spend(energy(20), 1, spentAt);
    expect(state.value).toBe(19);
    expect(settleEnergy(state, spentAt + 179_999).value).toBe(19);
    expect(settleEnergy(state, spentAt + 180_000).value).toBe(20);
  });

  it('energia odnowiona do pełna przed wydaniem też liczy się od wydania', () => {
    const spentAt = T0 + INTERVAL + 100_000;
    const state = spend(energy(19), 1, spentAt);
    expect(state.value).toBe(19);
    expect(settleEnergy(state, spentAt + 179_999).value).toBe(19);
    expect(settleEnergy(state, spentAt + 180_000).value).toBe(20);
  });

  it('wydanie poniżej maksimum zachowuje rozpoczęty odcinek odnawiania', () => {
    const state = spend(energy(10), 4, T0 + 100_000);
    expect(state.value).toBe(6);
    expect(settleEnergy(state, T0 + 179_999).value).toBe(6);
    expect(settleEnergy(state, T0 + 180_000).value).toBe(7);
  });

  it('można wydać dokładnie całą energię', () => {
    expect(spend(energy(6), 6, T0).value).toBe(0);
  });

  it('zwraca null, gdy energii brakuje', () => {
    expect(spendEnergy(energy(5), 6, T0)).toBeNull();
    expect(spendEnergy(energy(0), 1, T0 + 179_999)).toBeNull();
  });

  it('można wydać energię odnowioną do chwili wydania', () => {
    expect(spend(energy(0), 1, T0 + 180_000).value).toBe(0);
    expect(spend(energy(5), 6, T0 + 180_000).value).toBe(0);
  });

  it('koszt 0 (zbiór) przechodzi przy zerowej energii', () => {
    expect(spend(energy(0), 0, T0).value).toBe(0);
  });

  it('nie zmienia argumentu', () => {
    const input = energy(20);
    spendEnergy(input, 5, T0 + HOUR);
    expect(input).toEqual(energy(20));
  });
});

describe('refundEnergy', () => {
  it('poniżej maksimum zachowuje rozpoczęty odcinek odnawiania', () => {
    const state = refundEnergy(energy(10), 4, T0 + 100_000);
    expect(state).toEqual(energy(14));
    expect(settleEnergy(state, T0 + 179_999).value).toBe(14);
    expect(settleEnergy(state, T0 + 180_000).value).toBe(15);
  });

  it('dolicza energię odnowioną do chwili zwrotu', () => {
    expect(refundEnergy(energy(10), 4, T0 + 2 * INTERVAL + 1)).toEqual(
      energy(16, T0 + 2 * INTERVAL),
    );
  });

  it.each([
    { value: 14, elapsed: 0, amount: 6 },
    { value: 17, elapsed: 0, amount: 6 },
    { value: 14, elapsed: 3 * INTERVAL, amount: 6 },
    { value: 20, elapsed: 0, amount: 1 },
  ])('$value po $elapsed ms i zwrot $amount daje najwyżej 20', ({ value, elapsed, amount }) => {
    expect(refundEnergy(energy(value), amount, T0 + elapsed).value).toBe(20);
  });

  it('po zwrocie do pełna odnawianie liczy się od następnego wydania', () => {
    const spentAt = T0 + 100_000;
    const state = spend(refundEnergy(energy(17), 6, T0 + 50_000), 1, spentAt);
    expect(state).toEqual(energy(19, spentAt));
  });

  it('nie zmienia argumentu', () => {
    const input = energy(10);
    refundEnergy(input, 4, T0 + HOUR);
    expect(input).toEqual(energy(10));
  });
});

describe('nextEnergyAt', () => {
  it.each([0, 10, 19])('przy %i energii następna przychodzi 3 minuty po regenFrom', (value) => {
    const next = T0 + 180_000;
    expect(nextEnergyAt(energy(value))).toBe(next);
    expect(settleEnergy(energy(value), next - 1).value).toBe(value);
    expect(settleEnergy(energy(value), next).value).toBe(value + 1);
  });

  it('przy pełnej energii nie ma na co czekać, choćby regenFrom było dawno', () => {
    expect(nextEnergyAt(energy(20))).toBeNull();
    expect(nextEnergyAt(energy(20, 0))).toBeNull();
  });

  it('po odnowieniu punktu liczy od jego chwili, a nie od rozliczenia', () => {
    expect(nextEnergyAt(settleEnergy(energy(10), T0 + 200_000))).toBe(T0 + 360_000);
    expect(nextEnergyAt(settleEnergy(energy(19), T0 + 200_000))).toBeNull();
  });

  it('po wydaniu z pełnej energii liczy od wydania', () => {
    expect(nextEnergyAt(spend(energy(20), 1, T0 + HOUR))).toBe(T0 + HOUR + 180_000);
  });
});

describe('energyStateSchema', () => {
  it.each([energy(0), energy(20), energy(10, 0)])('przyjmuje $value od $regenFrom', (state) => {
    expect(energyStateSchema.parse(state)).toEqual(state);
  });

  it.each([
    ['wartość ujemna', energy(-1)],
    ['wartość ponad maksimum', energy(21)],
    ['wartość ułamkowa', energy(1.5)],
    ['ujemny czas', energy(10, -1)],
    ['ułamkowy czas', energy(10, 0.5)],
    ['czas jako tekst', { value: 10, regenFrom: '2026-12-23T00:00:00Z' }],
    ['nadmiarowe pole', { ...energy(10), max: 20 }],
  ])('odrzuca: %s', (_name, state) => {
    expect(energyStateSchema.safeParse(state).success).toBe(false);
  });
});
