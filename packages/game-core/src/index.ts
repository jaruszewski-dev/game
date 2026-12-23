import { START_MAP_SIZE } from '@osada/game-data';

export * from './commands';
export * from './energy';
export * from './levels';
export { applyCommand, queueSchedule, settleFarm } from './rules';
export * from './state';

export const startTileCount = (): number => START_MAP_SIZE ** 2;
