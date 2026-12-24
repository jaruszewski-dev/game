import type { FarmSnapshot, Sale } from '@osada/db';
import { type CommandErrorCode, commandSchema } from '@osada/game-core';
import type { CropId } from '@osada/game-data';
import { z } from 'zod';

// Kontrakt API farmy wspólny dla serwera i klienta: z `@osada/db` tylko typy.

/** Treść `POST /api/commands`. */
export const commandRequestSchema = z.strictObject({
  commandId: z.uuid(),
  /** Farma, którą widział gracz. Klient podaje ją zawsze; inna niż w sesji daje `FARM_CHANGED`. */
  farmId: z.uuid().optional(),
  revision: z.int().nonnegative(),
  command: commandSchema,
});

export type CommandRequest = z.infer<typeof commandRequestSchema>;

/** Odpowiedź 200 z `GET /api/farm`. */
export type FarmResponse = FarmSnapshot;

/**
 * `price` uwzględnia nasycenie gracza, `trend` nie. Zapłatę za N sztuk liczy `saleTotal` ze stanu
 * i `factor`; `nextChangeAt` to milisekundy epoki.
 */
export type Market = {
  nextChangeAt: number;
  crops: Record<CropId, { price: number; trend: -1 | 0 | 1; factor: number }>;
};

/** Odpowiedź 200 z `GET /api/market`: rynek na chwilę `serverTime`. */
export type MarketResponse = FarmSnapshot & { market: Market };

/**
 * Odpowiedź 200 z `POST /api/commands`, także na powtórzoną komendę. `market` jest przy każdej
 * komendzie `sell`, a `sale` tylko wtedy, gdy coś sprzedała.
 */
export type CommandResponse = FarmSnapshot & { sale?: Sale; market?: Market };

/** Odmowa komendy (409 i 422) z bieżącym stanem. */
export type CommandRejection = FarmSnapshot & {
  code: 'FARM_CHANGED' | 'STALE_REVISION' | CommandErrorCode;
};

/** Pozostałe błędy: sam kod, bez stanu. */
export type ApiErrorCode =
  'INVALID_REQUEST' | 'UNAUTHORIZED' | 'PAYLOAD_TOO_LARGE' | 'INTERNAL_ERROR';
