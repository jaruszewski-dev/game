import { cropIdSchema } from '@osada/game-data';
import { z } from 'zod';
import type { FarmState } from './state';

export const cancelActionCommandSchema = z.strictObject({
  type: z.literal('cancelAction'),
  actionId: z.int().positive(),
});

export type CancelActionCommand = z.infer<typeof cancelActionCommandSchema>;

export const clearCommandSchema = z.strictObject({
  type: z.literal('clear'),
  x: z.int(),
  y: z.int(),
});

export type ClearCommand = z.infer<typeof clearCommandSchema>;

export const tillCommandSchema = z.strictObject({
  type: z.literal('till'),
  x: z.int(),
  y: z.int(),
});

export type TillCommand = z.infer<typeof tillCommandSchema>;

export const sowCommandSchema = z.strictObject({
  type: z.literal('sow'),
  x: z.int(),
  y: z.int(),
  cropId: cropIdSchema,
});

export type SowCommand = z.infer<typeof sowCommandSchema>;

export const harvestCommandSchema = z.strictObject({
  type: z.literal('harvest'),
  x: z.int(),
  y: z.int(),
});

export type HarvestCommand = z.infer<typeof harvestCommandSchema>;

/** Kupuje jedno nasiono. */
export const buySeedsCommandSchema = z.strictObject({
  type: z.literal('buySeeds'),
  cropId: cropIdSchema,
});

export type BuySeedsCommand = z.infer<typeof buySeedsCommandSchema>;

/** Sprzedaje plony grze po bieżącej cenie rynkowej. */
export const sellCommandSchema = z.strictObject({
  type: z.literal('sell'),
  cropId: cropIdSchema,
  amount: z.int().positive(),
});

export type SellCommand = z.infer<typeof sellCommandSchema>;

/** Komendy gracza; `commandId` i `revision` należą do koperty API, nie do zasad. */
export const commandSchema = z.discriminatedUnion('type', [
  cancelActionCommandSchema,
  clearCommandSchema,
  tillCommandSchema,
  sowCommandSchema,
  harvestCommandSchema,
  buySeedsCommandSchema,
  sellCommandSchema,
]);

export type Command = z.infer<typeof commandSchema>;

export type CommandErrorCode =
  | 'queueFull'
  | 'tileBusy'
  | 'tileLocked'
  | 'tileBuiltOver'
  | 'noObstacle'
  | 'tileNotEmpty'
  | 'noBed'
  | 'bedOccupied'
  | 'notGrown'
  | 'noSeeds'
  | 'notEnoughProducts'
  | 'levelTooLow'
  | 'notEnoughCoins'
  | 'notEnoughEnergy'
  | 'inventoryFull'
  | 'actionNotFound';

export type Rejection = { ok: false; error: CommandErrorCode };

export type CommandResult = { ok: true; state: FarmState } | Rejection;
