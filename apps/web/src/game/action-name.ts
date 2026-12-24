import type { FarmState, TileCommand } from '@osada/game-core';
import { objectAt } from '@osada/game-core';
import { CROPS, OBSTACLES, type TilePosition } from '@osada/game-data';

/** Klucz nazwy tego, co stoi na polu. */
export function tileNameKey(farm: FarmState, tile: TilePosition) {
  const object = objectAt(farm, tile);
  if (!object) return 'game.menu.emptyTile';
  if (object.type === 'obstacle') return OBSTACLES[object.obstacleId].nameKey;
  return object.crop ? CROPS[object.crop.cropId].nameKey : 'game.menu.bed';
}

/** Klucz nazwy trwającej albo czekającej czynności. */
export const actionNameKey = ({ type }: TileCommand) => `actions.${type}`;
