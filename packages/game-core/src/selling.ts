import type { SellCommand } from './commands';
import { addToInventory } from './inventory';
import { saleTotal, saturate } from './market';
import type { InstantDefinition } from './rules';

export const sell: InstantDefinition<SellCommand> = {
  apply(state, { cropId, amount }, now, market) {
    if (!market) throw new Error('Sprzedaż wymaga mnożników rynku');
    if (state.inventory.products[cropId] < amount) return { ok: false, error: 'notEnoughProducts' };
    return {
      ok: true,
      state: {
        ...addToInventory(state, 'products', cropId, -amount),
        coins: state.coins + saleTotal(state, cropId, amount, market[cropId], now),
        saturation: {
          ...state.saturation,
          [cropId]: saturate(state.saturation[cropId], amount, now),
        },
      },
    };
  },
};
