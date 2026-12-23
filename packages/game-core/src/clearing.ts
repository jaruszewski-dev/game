import { OBSTACLES } from '@osada/game-data';
import type { ClearCommand } from './commands';
import { grantXp } from './levels';
import type { ActionDefinition } from './rules';
import { objectAt } from './state';

/** Przeszkoda zostaje w stanie do końca czynności, więc anulowanie nie ma czego cofać. */
export const clear: ActionDefinition<ClearCommand> = {
  prepare(state, command) {
    const object = objectAt(state, command);
    if (object?.type !== 'obstacle') return { ok: false, error: 'noObstacle' };
    const { energyCost, durationMs } = OBSTACLES[object.obstacleId];
    return { ok: true, state, energyCost, durationMs };
  },
  finish(state, { command, energyCost }, finishedAt) {
    const objects = state.objects.filter(({ x, y }) => x !== command.x || y !== command.y);
    return grantXp({ ...state, objects }, energyCost, finishedAt);
  },
};
