import { z } from 'zod';
import type { FarmState } from './state';

export const cancelActionCommandSchema = z.strictObject({
  type: z.literal('cancelAction'),
  actionId: z.int().positive(),
});

export type CancelActionCommand = z.infer<typeof cancelActionCommandSchema>;

/** Komendy gracza; `commandId` i `revision` należą do koperty API, nie do zasad. */
export const commandSchema = z.discriminatedUnion('type', [cancelActionCommandSchema]);

export type Command = z.infer<typeof commandSchema>;

export type CommandErrorCode = 'queueFull' | 'tileBusy' | 'notEnoughEnergy' | 'actionNotFound';

export type Rejection = { ok: false; error: CommandErrorCode };

export type CommandResult = { ok: true; state: FarmState } | Rejection;
