import { START_MAP_SIZE } from '@osada/game-data';

export * from './energy';
export * from './levels';
export * from './state';

export const startTileCount = (): number => START_MAP_SIZE ** 2;
