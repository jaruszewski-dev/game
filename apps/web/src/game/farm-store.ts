import { type FarmObject, type FarmState, loadFarmState, settleFarm } from '@osada/game-core';
import type { TilePosition } from '@osada/game-data';
import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { leaveTo } from '../auth/client';
import type { FarmResponse } from './farm-api';

const LOAD_TIMEOUT_MS = 15_000;

export type FarmStore = {
  /** `error` tylko wtedy, gdy nie ma czego pokazać: nieudane odświeżenie zostawia farmę. */
  status: 'loading' | 'error' | 'ready';
  /** Stan z serwera, rozliczony do `now`. */
  farm: FarmState | null;
  revision: number;
  /** Ile dodać do zegara gracza, żeby dostać czas serwera. */
  clockOffset: number;
  /** Czas serwera przy ostatnim odświeżeniu. */
  now: number;
  selectedTile: TilePosition | null;
  load(signal?: AbortSignal): Promise<void>;
  /** Nadpisuje wszystko danymi serwera. */
  applySnapshot(response: FarmResponse): void;
  /** Przesuwa czas i kończy czynności, których czas minął. */
  tick(): void;
  selectTile(tile: TilePosition | null): void;
};

/** Jeden na wejście do gry, a nie wspólny dla modułu: inne konto nie zobaczy cudzej farmy. */
export const createFarmStore = () =>
  createStore<FarmStore>()((set, get) => ({
    status: 'loading',
    farm: null,
    revision: 0,
    clockOffset: 0,
    now: 0,
    selectedTile: null,

    async load(signal) {
      if (!get().farm) set({ status: 'loading' });
      const timeout = AbortSignal.timeout(LOAD_TIMEOUT_MS);
      try {
        const response = await fetch('/api/farm', {
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
        // Ponowienie nic by nie dało.
        if (response.status === 401) return await leaveTo('/login');
        if (!response.ok) throw new Error(`GET /api/farm: ${response.status}`);
        const body: FarmResponse = await response.json();
        const state = loadFarmState(body.state);
        if (!signal?.aborted) get().applySnapshot({ ...body, state });
      } catch {
        if (!signal?.aborted && !get().farm) set({ status: 'error' });
      }
    },

    // Przesunięcie liczone przy odbiorze zostawia klienta odrobinę za serwerem, więc gra nie
    // pokaże gotowego plonu przed czasem.
    applySnapshot({ state, revision, serverTime }) {
      set({
        status: 'ready',
        farm: settleFarm(state, serverTime),
        revision,
        clockOffset: serverTime - Date.now(),
        now: serverTime,
      });
    },

    // Rozlicza poprzedni wynik, a nie stan z serwera: `farm.objects` jest wtedy tym samym
    // obiektem, dopóki nie skończy się jakaś czynność.
    tick() {
      const { farm, now: previous, clockOffset } = get();
      if (!farm) return;
      const now = Math.max(previous, Date.now() + clockOffset);
      set({ now, farm: settleFarm(farm, now) });
    },

    selectTile: (selectedTile) => set({ selectedTile }),
  }));

export type FarmStoreApi = ReturnType<typeof createFarmStore>;

export const FarmStoreContext = createContext<FarmStoreApi | null>(null);

export function useFarmStore(): FarmStoreApi {
  const store = useContext(FarmStoreContext);
  if (!store) throw new Error('Brak FarmStoreContext');
  return store;
}

export const hasBed = (objects: readonly FarmObject[] | undefined, { x, y }: TilePosition) =>
  objects?.some((object) => object.type === 'bed' && object.x === x && object.y === y) ?? false;

/** Wybieraj wąskie pola: samo `farm` zmienia się przy każdym odświeżeniu. */
export const useFarm = <T>(selector: (state: FarmStore) => T): T =>
  useStore(useFarmStore(), selector);
