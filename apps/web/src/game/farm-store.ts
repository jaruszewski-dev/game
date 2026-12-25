import {
  applyCommand,
  type Command,
  type CommandErrorCode,
  type CommandResult,
  type FarmObject,
  type FarmState,
  loadFarmState,
  saleTotal,
  settleFarm,
} from '@osada/game-core';
import type { CropId, TilePosition } from '@osada/game-data';
import { createContext, useContext } from 'react';
import { useStore } from 'zustand';
import { createStore } from 'zustand/vanilla';
import { leaveTo } from '../auth/client';
import type {
  ApiErrorCode,
  CommandRequest,
  CommandResponse,
  FarmResponse,
  Market,
  MarketResponse,
} from './farm-api';
import { postCommand } from './post-command';

const LOAD_TIMEOUT_MS = 15_000;
const TICK_MS = 1000;
/** Przerwy między kolejnymi próbami; ostatnia powtarza się bez końca. */
const RETRY_DELAYS_MS = [1000, 2000, 4000, 8000];

export const retryDelay = (failures: number): number =>
  RETRY_DELAYS_MS[Math.min(failures, RETRY_DELAYS_MS.length - 1)] as number;

/** Powód komunikatu dla gracza; każdy ma zdanie w `errors.json`. */
export type NoticeCode =
  CommandErrorCode | 'FARM_CHANGED' | 'STALE_REVISION' | ApiErrorCode | 'NETWORK';

/** Okna otwierane przyciskami HUD. */
export type WindowId = 'shop' | 'market';

/** Komenda, której serwer jeszcze nie potwierdził. */
export type OutboxEntry = {
  commandId: string;
  command: Command;
  /** Tylko przy `sell`: zapłata, którą gracz widział, gdy sprzedawał. */
  expectedCoins?: number;
};

/** Ceny z chwili `quotedAt` (czas serwera), ważne do `nextChangeAt`. */
export type QuotedMarket = Market & { quotedAt: number };

/** Wynik sprzedaży według serwera. */
export type SaleResult = { cropId: CropId; amount: number; coins: number; expectedCoins: number };

export type FarmStore = {
  /** `error` tylko wtedy, gdy nie ma czego pokazać: nieudane odświeżenie zostawia farmę. */
  status: 'loading' | 'error' | 'ready';
  /** To, co widzi gracz: `base` z przewidywanymi skutkami `outbox`. */
  farm: FarmState | null;
  /** Ostatni stan z serwera, rozliczony do `now`. */
  base: FarmState | null;
  /** Czyja to farma. Zostaje, gdy `farm` znika na czas ponownego wczytania. */
  farmId: string | null;
  revision: number;
  /** Ile dodać do zegara gracza, żeby dostać czas serwera. */
  clockOffset: number;
  /** Czas serwera przy ostatnim odświeżeniu. */
  now: number;
  /** Menu pola i okno wykluczają się: otwarcie jednego zamyka drugie. */
  selectedTile: TilePosition | null;
  openWindow: WindowId | null;
  /** Wysyłane po kolei, po jednej. */
  outbox: readonly OutboxEntry[];
  /** `retrying`: los pierwszej komendy z `outbox` jest nieznany, więc idzie jeszcze raz. */
  connection: 'ok' | 'retrying';
  notice: NoticeCode | null;
  /** Ostatnie znane ceny, być może nieważne: do sprzedaży służy `validMarket`. */
  market: QuotedMarket | null;
  /** Znika z zamknięciem rynku i z następną sprzedażą. */
  lastSale: SaleResult | null;
  /** Pobiera ceny, jedno żądanie naraz. `true`, gdy znamy ważne. */
  loadMarket(): Promise<boolean>;
  load(signal?: AbortSignal): Promise<void>;
  /** Nadpisuje wszystko danymi serwera, chyba że to starszy stan tej samej farmy. */
  applySnapshot(response: FarmResponse): void;
  /** Przesuwa czas i kończy czynności, których czas minął. */
  tick(): void;
  selectTile(tile: TilePosition | null): void;
  setWindow(openWindow: WindowId | null): void;
  /**
   * Pokazuje przewidywany skutek i wysyła komendę. `false`, gdy jej nie przyjęto: łamie zasady
   * (wtedy ustawia `notice`), trwa ponawianie, a przy `sell` także bez ważnych cen albo przed
   * wynikiem poprzedniej sprzedaży.
   */
  submit(command: Command): boolean;
  /** Ponawia nieudaną komendę od razu, bez czekania na swoją kolej. */
  retryNow(): void;
  dismissNotice(): void;
  /** Uruchamia zegar gry i wysyłanie komend; zwraca funkcję, która je zatrzymuje. */
  start(): () => void;
};

/** `null`, gdy ceny już się zmieniły albo jeszcze ich nie znamy. */
export const validMarket = ({ market, now }: Pick<FarmStore, 'market' | 'now'>) =>
  market && now < market.nextChangeAt ? market : null;

/** Sprzedaż, na której wynik czekamy; najwyżej jedna. */
export const pendingSale = (outbox: readonly OutboxEntry[]) => {
  for (const { command } of outbox) if (command.type === 'sell') return command;
  return null;
};

/** `null` dla sprzedaży: jej skutek pokazujemy dopiero z odpowiedzi serwera. */
const predict = (state: FarmState, command: Command, now: number): CommandResult | null =>
  command.type === 'sell' ? null : applyCommand(state, command, now);

/**
 * Niepotwierdzone komendy liczą się zawsze na bieżącą chwilę, więc bez odpowiedzi serwera żadna
 * czynność się nie skończy. Komenda, której nie da się już zastosować, nic nie zmienia.
 */
const withOutbox = (base: FarmState, outbox: readonly OutboxEntry[], now: number): FarmState =>
  outbox.reduce((state, { command }) => {
    const result = predict(state, command, now);
    return result?.ok ? result.state : state;
  }, base);

/** Jeden na wejście do gry, a nie wspólny dla modułu: inne konto nie zobaczy cudzej farmy. */
export const createFarmStore = () =>
  createStore<FarmStore>()((set, get) => {
    let running = false;
    let sending = false;
    /** Zamrożona od pierwszej próby: tylko dzięki temu powtórka nie wykona komendy drugi raz. */
    let envelope: CommandRequest | null = null;
    let failures = 0;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let quoting: Promise<boolean> | null = null;

    /** Odpowiedzi mogą przyjść nie po kolei, więc zostają ceny z późniejszej chwili. */
    const newerMarket = (market: Market, quotedAt: number): QuotedMarket => {
      const known = get().market;
      return known && known.quotedAt > quotedAt ? known : { ...market, quotedAt };
    };

    /** Zamknięcie rynku usuwa wynik, ale nie ten, który przyszedł już po zamknięciu. */
    const leaveMarket = () => (get().openWindow === 'market' ? { lastSale: null } : {});

    /** Ceny i wynik sprzedaży z odpowiedzi na komendę `entry`. */
    const saleChanges = (
      { command, expectedCoins = 0 }: OutboxEntry,
      { market, sale, serverTime }: CommandResponse,
    ): Partial<FarmStore> => ({
      ...(market && { market: newerMarket(market, serverTime) }),
      ...(command.type === 'sell' &&
        sale && { lastSale: { cropId: command.cropId, ...sale, expectedCoins } }),
    });

    const fetchMarket = async (): Promise<boolean> => {
      const { farmId } = get();
      try {
        const response = await fetch('/api/market', {
          signal: AbortSignal.timeout(LOAD_TIMEOUT_MS),
        });
        if (response.status === 401) return await leaveTo('/login');
        if (!response.ok) throw new Error(`GET /api/market: ${response.status}`);
        const { market, ...body }: MarketResponse = await response.json();
        const snapshot = { ...body, state: loadFarmState(body.state) };
        if (get().farmId !== farmId) return false;
        const changes = { market: newerMarket(market, snapshot.serverTime) };
        // Stan mógłby już zawierać skutek niepotwierdzonej komendy i policzyć go drugi raz.
        if (get().outbox.length > 0 && snapshot.farmId === farmId) set(changes);
        else adoptNewer(snapshot, changes);
        get().tick();
        return validMarket(get()) !== null;
      } catch {
        return false;
      }
    };

    /** Przyjmuje dane serwera razem ze zmianą kolejki, więc przewidywanie nie miga. */
    const adopt = (response: FarmResponse, requested: Partial<FarmStore> = {}) => {
      const { state, farmId, revision, serverTime } = response;
      const known = get();
      const switched = known.farmId !== null && farmId !== known.farmId;
      if (switched) {
        // Także koperta: jej komenda dotyczyła farmy poprzedniego konta.
        envelope = null;
        failures = 0;
        clearTimeout(retryTimer);
      }
      const changes: Partial<FarmStore> = switched
        ? {
            outbox: [],
            connection: 'ok',
            selectedTile: null,
            openWindow: null,
            market: null,
            lastSale: null,
            notice: 'FARM_CHANGED',
          }
        : requested;
      const outbox = changes.outbox ?? known.outbox;
      const base = settleFarm(state, serverTime);
      set({
        ...changes,
        status: 'ready',
        base,
        farm: withOutbox(base, outbox, serverTime),
        farmId,
        revision,
        clockOffset: serverTime - Date.now(),
        now: serverTime,
      });
    };

    /** Dla udanych odpowiedzi, które mogły się spóźnić: starszy stan tej samej farmy pomija. */
    const adoptNewer = (response: FarmResponse, changes: Partial<FarmStore> = {}) => {
      const { farm, farmId, revision } = get();
      if (farm && response.farmId === farmId && response.revision < revision) {
        set(changes);
        get().tick();
      } else {
        adopt(response, changes);
      }
    };

    const retryLater = () => {
      const delay = retryDelay(failures);
      failures += 1;
      set({ connection: 'retrying' });
      if (running) retryTimer = setTimeout(send, delay);
    };

    /** Wysyła pierwszą komendę z kolejki; kolejną dopiero po odpowiedzi. */
    const send = async (): Promise<void> => {
      const { outbox, farmId, revision } = get();
      const [head] = outbox;
      if (!running || sending || !head || !farmId) return;
      clearTimeout(retryTimer);
      // Bez `expectedCoins`: serwer odrzuca pola spoza kontraktu.
      const { commandId, command } = head;
      envelope ??= { commandId, command, farmId, revision };
      const sent = envelope;
      sending = true;
      const outcome = await postCommand(sent);
      // `sending` zostaje: strona zaraz zniknie, a kolejne komendy też byłyby bez sesji.
      if (outcome.type === 'signedOut') return leaveTo('/login');
      sending = false;
      // W czasie wysyłania przyszła farma innego konta, więc ta odpowiedź już nic nie znaczy.
      if (envelope !== sent) return send();
      if (outcome.type === 'unknown') return retryLater();

      envelope = null;
      failures = 0;
      if (outcome.type === 'broken') {
        set({
          base: null,
          farm: null,
          outbox: [],
          connection: 'ok',
          notice: outcome.code,
          selectedTile: null,
          openWindow: null,
          ...leaveMarket(),
        });
        return get().load();
      }
      if (outcome.type === 'rejected') {
        // Cała kolejka, bo dalsze komendy zakładały, że ta się uda.
        return adopt(outcome.response, { outbox: [], connection: 'ok', notice: outcome.code });
      }
      const waiting = get().outbox.slice(1);
      // Nowsza rewizja: w międzyczasie zmieniła farmę inna karta przeglądarki.
      const conflict = outcome.response.revision > sent.revision + 1 && waiting.length > 0;
      adoptNewer(outcome.response, {
        outbox: conflict ? [] : waiting,
        connection: 'ok',
        ...saleChanges(head, outcome.response),
        ...(conflict && { notice: 'STALE_REVISION' }),
      });
      return send();
    };

    return {
      status: 'loading',
      farm: null,
      base: null,
      farmId: null,
      revision: 0,
      clockOffset: 0,
      now: 0,
      selectedTile: null,
      openWindow: null,
      outbox: [],
      connection: 'ok',
      notice: null,
      market: null,
      lastSale: null,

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

      loadMarket() {
        quoting ??= fetchMarket().finally(() => {
          quoting = null;
        });
        return quoting;
      },

      // Przesunięcie liczone przy odbiorze zostawia klienta odrobinę za serwerem, więc gra nie
      // pokaże gotowego plonu przed czasem.
      applySnapshot: (response) => adoptNewer(response),

      // Rozlicza poprzedni wynik, a nie stan z serwera: `farm.objects` jest wtedy tym samym
      // obiektem, dopóki nie skończy się jakaś czynność.
      tick() {
        const { base: settled, outbox, now: previous, clockOffset } = get();
        if (!settled) return;
        const now = Math.max(previous, Date.now() + clockOffset);
        const base = settleFarm(settled, now);
        set({ now, base, farm: withOutbox(base, outbox, now) });
      },

      selectTile: (selectedTile) =>
        set(selectedTile ? { selectedTile, openWindow: null, ...leaveMarket() } : { selectedTile }),

      setWindow: (openWindow) =>
        set({
          openWindow,
          ...(openWindow && { selectedTile: null }),
          ...(openWindow !== 'market' && leaveMarket()),
        }),

      submit(command) {
        if (get().connection === 'retrying') return false;
        get().tick();
        const { farm, now, outbox } = get();
        if (!farm) return false;
        const entry: OutboxEntry = { commandId: crypto.randomUUID(), command };
        const changes: Partial<FarmStore> = {};
        if (command.type === 'sell') {
          const { cropId, amount } = command;
          const market = validMarket(get());
          if (!market || pendingSale(outbox)) return false;
          // Przed liczeniem zapłaty, bo to trwa tym dłużej, im więcej sztuk.
          if (amount > farm.inventory.products[cropId]) {
            set({ notice: 'notEnoughProducts' });
            return false;
          }
          entry.expectedCoins = saleTotal(farm, cropId, amount, market.crops[cropId].factor, now);
          changes.lastSale = null;
        } else {
          const result = applyCommand(farm, command, now);
          if (!result.ok) {
            set({ notice: result.error });
            return false;
          }
          changes.farm = result.state;
        }
        set({ ...changes, outbox: [...outbox, entry], notice: null });
        void send();
        return true;
      },

      retryNow() {
        if (get().connection === 'retrying') void send();
      },

      dismissNotice: () => set({ notice: null }),

      start() {
        const { tick, retryNow } = get();
        const timer = setInterval(tick, TICK_MS);
        window.addEventListener('online', retryNow);
        running = true;
        void send();
        return () => {
          running = false;
          clearInterval(timer);
          clearTimeout(retryTimer);
          window.removeEventListener('online', retryNow);
        };
      },
    };
  });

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
