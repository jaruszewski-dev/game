import type { FarmState, TileCommand } from '@osada/game-core';
import { objectAt } from '@osada/game-core';
import { CROPS, type CropId, OBSTACLES, type TilePosition } from '@osada/game-data';

/** Klucz nazwy tego, co stoi na polu. */
export function tileNameKey(farm: FarmState, tile: TilePosition) {
  const object = objectAt(farm, tile);
  if (!object) return 'game.menu.emptyTile';
  if (object.type === 'obstacle') return OBSTACLES[object.obstacleId].nameKey;
  return object.crop ? CROPS[object.crop.cropId].nameKey : 'game.menu.bed';
}

/** Klucz nazwy trwającej albo czekającej czynności. */
export const actionNameKey = ({ type }: TileCommand) => `actions.${type}`;

/** Klucz nazwy tego, czego dotyczy czynność; `null`, gdy mówi to już jej nazwa. */
export function actionObjectKey(farm: FarmState, command: TileCommand): string | null {
  if (command.type === 'till') return null;
  if (command.type === 'sow') return CROPS[command.cropId as CropId].nameKey;
  return tileNameKey(farm, command);
}
