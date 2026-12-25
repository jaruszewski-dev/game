import {
  applyCommand,
  type Command,
  createFarmState,
  type FarmState,
  settleFarm,
} from '@osada/game-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FarmResponse } from './farm-api';
import { createFarmStore } from './farm-store';
import { cropStage } from './map-instances';

/** Zegar serwera w chwili odpowiedzi. */
const T0 = 1_800_000_000_000;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const FARM_ID = '00000000-0000-4000-8000-00000000000a';
const LOAD_TIMEOUT = 15 * SECOND;

const GRASS = { x: 0, y: 0 };
const BED = { x: 1, y: 0 };

const farm: FarmState = settleFarm(
  {
    ...createFarmState(T0),
    nextObjectId: 3,
    objects: [
      { id: 1, type: 'obstacle', obstacleId: 'tallGrass', ...GRASS },
      { id: 2, type: 'bed', ...BED, crop: null },
    ],
    inventory: {
      seeds: { grain: 1, potato: 0, carrot: 0, tomato: 0 },
      products: { grain: 0, potato: 0, carrot: 0, tomato: 0 },
    },
  },
  T0,
);

const after = (command: Command): FarmState => {
  const result = applyCommand(farm, command, T0);
  if (!result.ok) throw new Error(result.error);
  return result.state;
};

const snapshot = (state: FarmState = farm, revision = 7, serverTime = T0): FarmResponse => ({
  farmId: FARM_ID,
  state,
  revision,
  serverTime,
});

const fetchMock = vi.fn<typeof fetch>();
const replace = vi.fn<(path: string) => void>();

const respondWith = (body: unknown, status = 200) =>
  fetchMock.mockImplementationOnce(async () => Response.json(body, { status }));

/** Serwer, który nie odpowiada: żądanie kończy tylko jego własny sygnał. */
const hang = () =>
  fetchMock.mockImplementationOnce(
    (_input, init) =>
      new Promise((_resolve, reject) => {
        const signal = init?.signal;
        if (signal?.aborted) reject(signal.reason);
        signal?.addEventListener('abort', () => reject(signal.reason));
      }),
  );

async function loadedStore(response: FarmResponse = snapshot()) {
  respondWith(response);
  const store = createFarmStore();
  await store.getState().load();
  expect(store.getState().status).toBe('ready');
  return store;
}

/** Mija `ms` na zegarze gracza, potem jedno odświeżenie. */
function tickAfter(store: ReturnType<typeof createFarmStore>, ms: number) {
  vi.setSystemTime(Date.now() + ms);
  store.getState().tick();
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  fetchMock.mockReset();
  replace.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('window', { location: { replace } });
  // Prawdziwy `AbortSignal.timeout` nie używa podstawionego zegara.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), ms);
    return controller.signal;
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('wczytanie farmy', () => {
  it('przed odpowiedzią trwa wczytywanie, bez farmy i wybranego pola', () => {
    const { status, farm, selectedTile } = createFarmStore().getState();
    expect({ status, farm, selectedTile }).toEqual({
      status: 'loading',
      farm: null,
      selectedTile: null,
    });
  });

  it('po odpowiedzi ma stan, rewizję i czas serwera', async () => {
    const store = await loadedStore();
    expect(String(fetchMock.mock.calls[0]?.[0])).toBe('/api/farm');
    expect(store.getState()).toMatchObject({ farm, revision: 7, now: T0 });
  });

  it('każdy magazyn jest osobny: nowe konto nie widzi poprzedniej farmy', async () => {
    await loadedStore();
    expect(createFarmStore().getState().farm).toBeNull();
  });
});

describe('błąd wczytania', () => {
  const failures: [string, () => void][] = [
    ['brak sieci', () => fetchMock.mockRejectedValueOnce(new TypeError('fetch failed'))],
    ['błąd serwera', () => respondWith({ code: 'INTERNAL_ERROR' }, 500)],
    ['niepoprawny stan', () => respondWith({ ...snapshot(), state: { ...farm, coins: -1 } })],
    [
      'nieznana wersja stanu',
      () => respondWith({ ...snapshot(), state: { ...farm, schemaVersion: 999 } }),
    ],
    [
      'odpowiedź inna niż JSON',
      () => fetchMock.mockImplementationOnce(async () => new Response('<html></html>')),
    ],
  ];

  it.each(failures)('%s: pokazuje błąd, a ponowienie wczytuje farmę', async (_name, fail) => {
    const store = createFarmStore();
    fail();
    await store.getState().load();
    expect(store.getState()).toMatchObject({ status: 'error', farm: null });
    expect(replace).not.toHaveBeenCalled();

    respondWith(snapshot());
    const retry = store.getState().load();
    expect(store.getState().status).toBe('loading');
    await retry;
    expect(store.getState()).toMatchObject({ status: 'ready', farm, revision: 7 });
  });

  it('brak odpowiedzi przez 15 s to błąd', async () => {
    const store = createFarmStore();
    hang();
    const loading = store.getState().load(new AbortController().signal);
    await vi.advanceTimersByTimeAsync(LOAD_TIMEOUT - 1);
    expect(store.getState().status).toBe('loading');
    await vi.advanceTimersByTimeAsync(1);
    await loading;
    expect(store.getState().status).toBe('error');
  });

  it('wygasła sesja prowadzi do logowania zamiast do błędu', async () => {
    const store = createFarmStore();
    respondWith({ code: 'UNAUTHORIZED' }, 401);
    // Przejście na inną stronę może nigdy nie zakończyć obietnicy.
    void store.getState().load();
    await vi.advanceTimersByTimeAsync(0);
    expect(replace.mock.calls).toEqual([['/login']]);
    expect(store.getState().status).toBe('loading');
  });

  it('przerwanie przez odmontowanie nie jest błędem i nie psuje kolejnego wczytania', async () => {
    const store = createFarmStore();
    const statuses: string[] = [];
    store.subscribe(({ status }) => statuses.push(status));
    const unmount = new AbortController();
    hang();
    const aborted = store.getState().load(unmount.signal);
    unmount.abort();
    respondWith(snapshot());
    await store.getState().load(new AbortController().signal);
    await aborted;
    expect(store.getState().status).toBe('ready');
    expect(statuses).not.toContain('error');
  });

  it('nieudane odświeżenie nie zabiera wczytanej farmy', async () => {
    const store = await loadedStore();
    respondWith({ code: 'INTERNAL_ERROR' }, 500);
    await store.getState().load();
    expect(store.getState()).toMatchObject({ status: 'ready', farm, revision: 7 });
  });
});

describe('czas serwera', () => {
  it.each([
    ['spieszy się o godzinę', HOUR],
    ['spóźnia się o godzinę', -HOUR],
  ])('zegar gracza %s: gra liczy czas serwera', async (_name, skew) => {
    vi.setSystemTime(T0 + skew);
    const store = await loadedStore();
    expect(store.getState().clockOffset).toBe(-skew);
    tickAfter(store, 5 * SECOND);
    expect(store.getState().now).toBe(T0 + 5 * SECOND);
  });

  it('przesunięcie liczy się od odebrania odpowiedzi, więc gra nie wyprzedza serwera', async () => {
    const store = createFarmStore();
    fetchMock.mockImplementationOnce(async () => {
      vi.setSystemTime(T0 + 2 * SECOND);
      return Response.json(snapshot());
    });
    await store.getState().load();
    expect(store.getState().clockOffset).toBe(-2 * SECOND);
    tickAfter(store, SECOND);
    expect(store.getState().now).toBe(T0 + SECOND);
  });

  it('cofnięcie zegara gracza nie cofa gry', async () => {
    const store = await loadedStore();
    tickAfter(store, MINUTE);
    tickAfter(store, -HOUR);
    expect(store.getState().now).toBe(T0 + MINUTE);
  });

  it('przed wczytaniem odświeżenie nic nie robi', () => {
    const store = createFarmStore();
    expect(() => tickAfter(store, SECOND)).not.toThrow();
    expect(store.getState()).toMatchObject({ status: 'loading', farm: null });
  });
});

describe('upływ czasu', () => {
  it('przeszkoda znika w chwili końca czyszczenia', async () => {
    const store = await loadedStore(snapshot(after({ type: 'clear', ...GRASS })));
    const types = () => store.getState().farm?.objects.map(({ type }) => type);
    tickAfter(store, 2 * MINUTE - 1);
    expect(types()).toEqual(['obstacle', 'bed']);
    tickAfter(store, 1);
    expect(types()).toEqual(['bed']);
    expect(store.getState().farm?.queue.actions).toEqual([]);
  });

  it('`objects` zmienia się tylko wtedy, gdy kończy się czynność', async () => {
    const store = await loadedStore(snapshot(after({ type: 'clear', ...GRASS })));
    const objects = () => store.getState().farm?.objects;
    const before = objects();
    tickAfter(store, SECOND);
    tickAfter(store, SECOND);
    expect(objects()).toBe(before);

    tickAfter(store, 2 * MINUTE);
    const cleared = objects();
    expect(cleared).not.toBe(before);
    tickAfter(store, SECOND);
    tickAfter(store, SECOND);
    expect(objects()).toBe(cleared);
  });

  it('karta w tle nadrabia jednym odświeżeniem: roślina rośnie od końca siania', async () => {
    const store = await loadedStore(snapshot(after({ type: 'sow', ...BED, cropId: 'grain' })));
    tickAfter(store, HOUR);
    const { farm: current, now } = store.getState();
    const bed = current?.objects.find(({ type }) => type === 'bed');
    const crop = bed?.type === 'bed' ? bed.crop : null;
    expect(crop).toEqual({ cropId: 'grain', grownAt: T0 + 30 * SECOND + 10 * MINUTE });
    expect(crop && cropStage(crop, now)).toBe('ready');
  });
});

describe('applySnapshot', () => {
  it('nadpisuje stan, rewizję i czas danymi serwera', async () => {
    const store = await loadedStore();
    // Zegar gracza przeskoczył, więc gra jest godzinę przed serwerem.
    tickAfter(store, HOUR);
    const next = after({ type: 'clear', ...GRASS });
    store.getState().applySnapshot(snapshot(next, 8, T0 + SECOND));
    expect(store.getState()).toMatchObject({ revision: 8, now: T0 + SECOND });
    expect(store.getState().farm).toEqual(settleFarm(next, T0 + SECOND));
    expect(store.getState().clockOffset).toBe(SECOND - HOUR);
    tickAfter(store, SECOND);
    expect(store.getState().now).toBe(T0 + 2 * SECOND);
  });
});

describe('wybrane pole', () => {
  it('można wybrać, zmienić i wyczyścić; upływ czasu go nie rusza', async () => {
    const store = await loadedStore();
    store.getState().selectTile(GRASS);
    store.getState().selectTile(BED);
    tickAfter(store, SECOND);
    expect(store.getState().selectedTile).toEqual(BED);
    store.getState().selectTile(null);
    expect(store.getState().selectedTile).toBeNull();
  });
});

describe('otwarte okno', () => {
  it('na początku żadne; upływ czasu go nie zamyka', async () => {
    const store = await loadedStore();
    expect(store.getState().openWindow).toBeNull();
    store.getState().setWindow('shop');
    tickAfter(store, SECOND);
    expect(store.getState().openWindow).toBe('shop');
    store.getState().setWindow(null);
    expect(store.getState().openWindow).toBeNull();
  });

  it('otwarcie okna zamyka menu pola, a wybór pola zamyka okno', async () => {
    const store = await loadedStore();
    store.getState().selectTile(GRASS);
    store.getState().setWindow('shop');
    expect(store.getState()).toMatchObject({ openWindow: 'shop', selectedTile: null });
    store.getState().selectTile(BED);
    expect(store.getState()).toMatchObject({ openWindow: null, selectedTile: BED });
  });

  it('zamknięcie jednego nie rusza drugiego', async () => {
    const store = await loadedStore();
    store.getState().setWindow('shop');
    store.getState().selectTile(null);
    expect(store.getState().openWindow).toBe('shop');
    store.getState().selectTile(GRASS);
    store.getState().setWindow(null);
    expect(store.getState().selectedTile).toEqual(GRASS);
  });
});
