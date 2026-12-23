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

/** Komendy gracza; `commandId` i `revision` należą do koperty API, nie do zasad. */
export const commandSchema = z.discriminatedUnion('type', [
  cancelActionCommandSchema,
  clearCommandSchema,
]);

export type Command = z.infer<typeof commandSchema>;

export type CommandErrorCode =
  'queueFull' | 'tileBusy' | 'tileLocked' | 'noObstacle' | 'notEnoughEnergy' | 'actionNotFound';

export type Rejection = { ok: false; error: CommandErrorCode };

export type CommandResult = { ok: true; state: FarmState } | Rejection;
