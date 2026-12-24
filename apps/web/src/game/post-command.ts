import { loadFarmState } from '@osada/game-core';
import type {
  ApiErrorCode,
  CommandRejection,
  CommandRequest,
  CommandResponse,
  FarmResponse,
} from './farm-api';

const REQUEST_TIMEOUT_MS = 15_000;

export type CommandOutcome =
  | { type: 'accepted'; response: CommandResponse }
  | { type: 'rejected'; code: CommandRejection['code']; response: FarmResponse }
  | { type: 'signedOut' }
  /** Ponowienie nic by nie dało, a stan gry jest niepewny. */
  | { type: 'broken'; code: ApiErrorCode }
  /** Nie wiadomo, czy serwer wykonał komendę: trzeba wysłać tę samą kopertę jeszcze raz. */
  | { type: 'unknown' };

/** Jedna próba wysłania komendy. Nigdy nie rzuca. */
export async function postCommand(request: CommandRequest): Promise<CommandOutcome> {
  let status: number;
  let body: CommandResponse | CommandRejection;
  try {
    const response = await fetch('/api/commands', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    status = response.status;
    if (status === 401) return { type: 'signedOut' };
    if (status === 400) return { type: 'broken', code: 'INVALID_REQUEST' };
    if (status === 413) return { type: 'broken', code: 'PAYLOAD_TOO_LARGE' };
    if (status !== 200 && status !== 409 && status !== 422) return { type: 'unknown' };
    body = await response.json();
  } catch {
    return { type: 'unknown' };
  }

  try {
    const response = { ...body, state: loadFarmState(body.state) };
    // Kod ma tylko odmowa (409 i 422).
    return 'code' in response
      ? { type: 'rejected', code: response.code, response }
      : { type: 'accepted', response };
  } catch {
    return { type: 'broken', code: 'INTERNAL_ERROR' };
  }
}
