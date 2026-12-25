import { applyCommand, type CommandErrorCode, type FarmState } from '@osada/game-core';
import type { CropId } from '@osada/game-data';

/** Dlaczego gracz nie może teraz kupić nasiona; `null`, gdy może. */
export function buyError(farm: FarmState, now: number, cropId: CropId): CommandErrorCode | null {
  const result = applyCommand(farm, { type: 'buySeeds', cropId }, now);
  return result.ok ? null : result.error;
}
