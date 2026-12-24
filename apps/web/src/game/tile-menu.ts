import {
  applyCommand,
  type Command,
  type CommandErrorCode,
  type FarmState,
  objectAt,
  queueSchedule,
  settleFarm,
  type TileCommand,
} from '@osada/game-core';
import { CROPS, type CropId, type TilePosition } from '@osada/game-data';

export type TileOption = {
  command: Extract<Command, TilePosition>;
  energyCost: number;
  durationMs: number;
};

/** Co można zrobić na polu albo dlaczego nic. */
export type TileMenu = {
  options: TileOption[];
  reason: CommandErrorCode | null;
  growing: { cropId: CropId; remainingMs: number } | null;
  queued: { command: TileCommand; startsAt: number; finishesAt: number } | null;
};

const CROP_IDS = Object.keys(CROPS) as CropId[];

/** Czynności pasujące do tego, co stoi na polu; czy wolno je zacząć, mówi dopiero `applyCommand`. */
function candidates(farm: FarmState, { x, y }: TilePosition): TileOption['command'][] {
  const object = objectAt(farm, { x, y });
  if (!object) return [{ type: 'till', x, y }];
  if (object.type === 'obstacle') return [{ type: 'clear', x, y }];
  if (object.crop) return [{ type: 'harvest', x, y }];
  const owned = CROP_IDS.filter((cropId) => farm.inventory.seeds[cropId] > 0);
  // Bez nasion próbujemy z pierwszą uprawą, żeby powód podały zasady gry.
  return (owned.length > 0 ? owned : CROP_IDS.slice(0, 1)).map((cropId) => ({
    type: 'sow',
    x,
    y,
    cropId,
  }));
}

export function tileMenu(state: FarmState, tile: TilePosition, now: number): TileMenu {
  const farm = settleFarm(state, now);
  const menu: TileMenu = { options: [], reason: null, growing: null, queued: null };

  const index = farm.queue.actions.findIndex(
    ({ command }) => command.x === tile.x && command.y === tile.y,
  );
  const action = farm.queue.actions[index];
  const times = queueSchedule(farm)[index];
  if (action && times) {
    const { startsAt, finishesAt } = times;
    return { ...menu, queued: { command: action.command, startsAt, finishesAt } };
  }

  const object = objectAt(farm, tile);
  if (object?.type === 'bed' && object.crop && now < object.crop.grownAt) {
    const { cropId, grownAt } = object.crop;
    return { ...menu, growing: { cropId, remainingMs: grownAt - now } };
  }

  for (const command of candidates(farm, tile)) {
    const result = applyCommand(farm, command, now);
    const added = result.ok ? result.state.queue.actions.at(-1) : undefined;
    if (added) {
      const { energyCost, durationMs } = added;
      menu.options.push({ command, energyCost, durationMs });
    } else if (!result.ok) {
      menu.reason ??= result.error;
    }
  }
  return menu;
}
