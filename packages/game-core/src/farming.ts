import { ACTIONS, CROPS, type CropId, HARVEST_YIELD, type TilePosition } from '@osada/game-data';
import type { BuySeedsCommand, HarvestCommand, SowCommand, TillCommand } from './commands';
import { grantXp, levelForXp } from './levels';
import type { ActionDefinition, InstantDefinition } from './rules';
import { type Bed, type FarmState, objectAt } from './state';

const bedAt = (state: FarmState, tile: TilePosition): Bed | undefined => {
  const object = objectAt(state, tile);
  return object?.type === 'bed' ? object : undefined;
};

const withCrop = (state: FarmState, tile: TilePosition, crop: Bed['crop']): FarmState => ({
  ...state,
  objects: state.objects.map((object) =>
    object.type === 'bed' && object.x === tile.x && object.y === tile.y
      ? { ...object, crop }
      : object,
  ),
});

export const addToInventory = (
  state: FarmState,
  kind: keyof FarmState['inventory'],
  cropId: CropId,
  amount: number,
): FarmState => {
  const counts = state.inventory[kind];
  return {
    ...state,
    inventory: { ...state.inventory, [kind]: { ...counts, [cropId]: counts[cropId] + amount } },
  };
};

export const till: ActionDefinition<TillCommand> = {
  prepare(state, command) {
    if (objectAt(state, command)) return { ok: false, error: 'tileNotEmpty' };
    const { energyCost, durationMs } = ACTIONS.till;
    return { ok: true, state, energyCost, durationMs };
  },
  finish(state, { command: { x, y } }) {
    const id = state.nextObjectId;
    return {
      ...state,
      nextObjectId: id + 1,
      objects: [...state.objects, { id, type: 'bed', x, y, crop: null }],
    };
  },
};

/** Nasiono schodzi przy dodaniu do kolejki. Poziom sprawdza zakup, a XP nigdy nie spada. */
export const sow: ActionDefinition<SowCommand> = {
  prepare(state, command) {
    const bed = bedAt(state, command);
    if (!bed) return { ok: false, error: 'noBed' };
    if (bed.crop) return { ok: false, error: 'bedOccupied' };
    if (state.inventory.seeds[command.cropId] < 1) return { ok: false, error: 'noSeeds' };
    const { energyCost, durationMs } = ACTIONS.sow;
    return {
      ok: true,
      state: addToInventory(state, 'seeds', command.cropId, -1),
      energyCost,
      durationMs,
    };
  },
  finish(state, { command }, finishedAt) {
    const { cropId } = command;
    return withCrop(state, command, { cropId, grownAt: finishedAt + CROPS[cropId].growthMs });
  },
  undo(state, { command }) {
    return addToInventory(state, 'seeds', command.cropId, 1);
  },
};

/** Roślina zostaje na grządce do końca czynności, więc anulowanie nie ma czego cofać. */
export const harvest: ActionDefinition<HarvestCommand> = {
  prepare(state, command, now) {
    const bed = bedAt(state, command);
    if (!bed) return { ok: false, error: 'noBed' };
    if (!bed.crop || now < bed.crop.grownAt) return { ok: false, error: 'notGrown' };
    const { energyCost, durationMs } = ACTIONS.harvest;
    return { ok: true, state, energyCost, durationMs };
  },
  finish(state, { command }, finishedAt) {
    const crop = bedAt(state, command)?.crop;
    if (!crop) throw new Error(`Brak rośliny do zbioru na polu ${command.x},${command.y}`);
    const harvested = addToInventory(
      withCrop(state, command, null),
      'products',
      crop.cropId,
      HARVEST_YIELD,
    );
    return grantXp(harvested, CROPS[crop.cropId].harvestXp, finishedAt);
  },
};

export const buySeeds: InstantDefinition<BuySeedsCommand> = {
  apply(state, { cropId }) {
    const { seedPrice, unlockLevel } = CROPS[cropId];
    if (levelForXp(state.xp) < unlockLevel) return { ok: false, error: 'levelTooLow' };
    if (state.coins < seedPrice) return { ok: false, error: 'notEnoughCoins' };
    const paid = { ...state, coins: state.coins - seedPrice };
    return { ok: true, state: addToInventory(paid, 'seeds', cropId, 1) };
  },
};
