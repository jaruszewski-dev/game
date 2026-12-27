import { START_MAP_SIZE } from '@osada/game-data';

export * from './commands';
export * from './energy';
export {
  hasRoom,
  type InventoryKind,
  type InventorySlot,
  inventorySlots,
} from './inventory';
export * from './levels';
export {
  type CropSaturation,
  type MarketFactors,
  marketFactors,
  marketHour,
  nextMarketChangeAt,
  priceTrend,
  saleTotal,
  saturationUnits,
  unitPrice,
} from './market';
export { applyCommand, queueSchedule, settleFarm } from './rules';
export * from './state';

export const startTileCount = (): number => START_MAP_SIZE ** 2;
