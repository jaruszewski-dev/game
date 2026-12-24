import { ENERGY } from '@osada/game-data';
import { z } from 'zod';

/** `value` to energia w chwili `regenFrom` (ms epoki), od której liczy się odnawianie. */
export const energyStateSchema = z.strictObject({
  value: z.int().nonnegative().max(ENERGY.max),
  regenFrom: z.int().nonnegative(),
});

export type EnergyState = z.infer<typeof energyStateSchema>;

/** Dolicza energię odnowioną do `now`; rozpoczęty odcinek odnawiania nie przepada. */
export const settleEnergy = ({ value, regenFrom }: EnergyState, now: number): EnergyState => {
  const intervals = Math.floor((now - regenFrom) / ENERGY.regenIntervalMs);
  const gained = Math.max(0, Math.min(intervals, ENERGY.max - value));
  return { value: value + gained, regenFrom: regenFrom + gained * ENERGY.regenIntervalMs };
};

/** Kiedy przybędzie następny punkt; `null` przy pełnej energii. Stan musi być rozliczony. */
export const nextEnergyAt = ({ value, regenFrom }: EnergyState): number | null =>
  value < ENERGY.max ? regenFrom + ENERGY.regenIntervalMs : null;

/** Zwraca `null`, gdy energii brakuje. Przy pełnej energii odnawianie rusza od `now`. */
export const spendEnergy = (
  energy: EnergyState,
  amount: number,
  now: number,
): EnergyState | null => {
  const { value, regenFrom } = settleEnergy(energy, now);
  if (value < amount) return null;
  return { value: value - amount, regenFrom: value === ENERGY.max ? now : regenFrom };
};

/** Oddaje energię za anulowaną czynność; nadwyżka ponad maksimum przepada. */
export const refundEnergy = (energy: EnergyState, amount: number, now: number): EnergyState => {
  const { value, regenFrom } = settleEnergy(energy, now);
  return { value: Math.min(ENERGY.max, value + amount), regenFrom };
};
