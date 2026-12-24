import { ENERGY, LEVELS } from '@osada/game-data';
import type { FarmState } from './state';

/** Poziom wynika z łącznego XP, więc nie jest zapisywany w stanie. */
export const levelForXp = (xp: number): number =>
  LEVELS.filter(({ totalXp }) => totalXp <= xp).length;

export type LevelProgress = { level: number; from: number; to: number | null };

/** Progi XP bieżącego i następnego poziomu; na ostatnim `to` jest `null`. */
export const levelProgress = (xp: number): LevelProgress => {
  const level = levelForXp(xp);
  const totalXpOf = (wanted: number) =>
    LEVELS.find((definition) => definition.level === wanted)?.totalXp;
  return { level, from: totalXpOf(level) ?? 0, to: totalXpOf(level + 1) ?? null };
};

/** Dodaje XP; awans uzupełnia energię do pełna. */
export const grantXp = (state: FarmState, amount: number, now: number): FarmState => {
  const xp = state.xp + amount;
  const leveledUp = levelForXp(xp) > levelForXp(state.xp);
  return {
    ...state,
    xp,
    energy: leveledUp ? { value: ENERGY.max, regenFrom: now } : state.energy,
  };
};
