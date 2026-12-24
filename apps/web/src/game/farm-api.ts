import type { FarmSnapshot } from '@osada/db';
import { type CommandErrorCode, commandSchema } from '@osada/game-core';
import { z } from 'zod';

// Kontrakt API farmy wspólny dla serwera i klienta: z `@osada/db` tylko typy.

/** Treść `POST /api/commands`. */
export const commandRequestSchema = z.strictObject({
  commandId: z.uuid(),
  revision: z.int().nonnegative(),
  // Karta 26 usuwa to ograniczenie, gdy serwer zacznie podawać mnożniki rynku. Do tego czasu
  // `applyCommand` rzuciłoby błąd, czyli sprzedaż dałaby 500 zamiast 400.
  command: commandSchema.refine(({ type }) => type !== 'sell', {
    error: 'Sprzedaż nie jest jeszcze dostępna',
  }),
});

export type CommandRequest = z.infer<typeof commandRequestSchema>;

/** Odpowiedź 200 z `GET /api/farm` i `POST /api/commands`, także na powtórzoną komendę. */
export type FarmResponse = FarmSnapshot;

/** Odmowa komendy (409 i 422) z bieżącym stanem. */
export type CommandRejection = FarmSnapshot & { code: 'STALE_REVISION' | CommandErrorCode };

/** Pozostałe błędy: sam kod, bez stanu. */
export type ApiErrorCode =
  'INVALID_REQUEST' | 'UNAUTHORIZED' | 'PAYLOAD_TOO_LARGE' | 'INTERNAL_ERROR';
