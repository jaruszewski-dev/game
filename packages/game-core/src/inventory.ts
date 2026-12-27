import { type CropId, cropIdSchema, HARVEST_YIELD, INVENTORY } from '@osada/game-data';
import { sowCommandSchema } from './commands';
import { type FarmState, objectAt } from './state';

export type InventoryKind = keyof FarmState['inventory'];

export type InventorySlot = { kind: InventoryKind; cropId: CropId; count: number };

const KINDS: readonly InventoryKind[] = ['seeds', 'products'];

/** Nie sprawdza miejsca: robi to `hasRoom` przy zakupie i zleceniu zbioru. */
export const addToInventory = (
  state: FarmState,
  kind: InventoryKind,
  cropId: CropId,
  amount: number,
): FarmState => {
  const counts = state.inventory[kind];
  return {
    ...state,
    inventory: { ...state.inventory, [kind]: { ...counts, [cropId]: counts[cropId] + amount } },
  };
};

/** Tylko zajęte sloty. Farma sprzed limitu może ich mieć więcej niż `INVENTORY.slots`. */
export const inventorySlots = (inventory: FarmState['inventory']): InventorySlot[] =>
  KINDS.flatMap((kind) =>
    cropIdSchema.options.flatMap((cropId) => {
      const total = inventory[kind][cropId];
      return Array.from({ length: Math.ceil(total / INVENTORY.stackSize) }, (_, index) => ({
        kind,
        cropId,
        count: Math.min(INVENTORY.stackSize, total - index * INVENTORY.stackSize),
      }));
    }),
  );

/** Dolicza plony zleconych zbiorów i nasiona, które wrócą po anulowaniu siania. */
const withReservations = (state: FarmState): FarmState =>
  state.queue.actions.reduce((reserved, { command }) => {
    if (command.type === 'sow')
      return addToInventory(reserved, 'seeds', sowCommandSchema.parse(command).cropId, 1);
    if (command.type !== 'harvest') return reserved;
    const bed = objectAt(state, command);
    return bed?.type === 'bed' && bed.crop
      ? addToInventory(reserved, 'products', bed.crop.cropId, HARVEST_YIELD)
      : reserved;
  }, state);

/** Czy po dołożeniu `amount` sztuk wszystko, razem z rezerwacjami, mieści się w slotach. */
export const hasRoom = (
  state: FarmState,
  kind: InventoryKind,
  cropId: CropId,
  amount: number,
): boolean => {
  const { inventory } = addToInventory(withReservations(state), kind, cropId, amount);
  return inventorySlots(inventory).length <= INVENTORY.slots;
};
