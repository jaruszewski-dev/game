import {
  applyCommand,
  type Command,
  createFarmState,
  type FarmState,
  settleFarm,
} from '@osada/game-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type CommandRejection,
  type CommandRequest,
  commandRequestSchema,
  type FarmResponse,
} from './farm-api';
import { createFarmStore } from './farm-store';

/** Zegar gracza i serwera na początku testu. */
const T0 = 1_800_000_000_000;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
/** Droga odpowiedzi z serwera; komenda dociera od razu. */
const LATENCY = 100;
const REQUEST_TIMEOUT = 15 * SECOND;

const FARM_A = '00000000-0000-4000-8000-00000000000a';
const FARM_B = '00000000-0000-4000-8000-00000000000b';

const GRASS = { x: 0, y: 0 };
const BED = { x: 1, y: 0 };
const RIPE = { x: 2, y: 0 };
const EMPTY = { x: 3, y: 0 };

const CLEAR: Command = { type: 'clear', ...GRASS };
const TILL: Command = { type: 'till', ...EMPTY };
const SOW: Command = { type: 'sow', ...BED, cropId: 'grain' };
const HARVEST: Command = { type: 'harvest', ...RIPE };
const BUY: Command = { type: 'buySeeds', cropId: 'grain' };

const initialFarm: FarmState = {
  ...createFarmState(T0),
  nextObjectId: 4,
  objects: [
    { id: 1, type: 'obstacle', obstacleId: 'tallGrass', ...GRASS },
    { id: 2, type: 'bed', ...BED, crop: null },
    { id: 3, type: 'bed', ...RIPE, crop: { cropId: 'grain', grownAt: T0 - MINUTE } },
  ],
  inventory: {
    seeds: { grain: 1, potato: 0, carrot: 0, tomato: 0 },
    products: { grain: 1, potato: 0, carrot: 0, tomato: 0 },
  },
};

const run = (state: FarmState, command: Command, now: number): FarmState => {
  const result = applyCommand(state, command, now);
  if (!result.ok) throw new Error(result.error);
  return result.state;
};

/**
 * Los jednego żądania. `down`: nie dotarło; `lost`: wykonane, ale odpowiedź przepadła;
 * `hang`: wykonane, ale odpowiedź nigdy nie przychodzi.
 */
type Fault = 'down' | 'lost' | 'hang' | { status: number; body: unknown };

/** Serwer z zasadami `runCommand`: powtórzony `commandId` nie działa drugi raz. */
function createServer() {
  const done = new Set<string>();
  let pending = 0;

  const server = {
    farmId: FARM_A,
    state: initialFarm,
    revision: 7,
    /** Losy kolejnych komend; potem wszystko działa. */
    faults: [] as Fault[],
    /** Zmienia udane odpowiedzi na komendy. */
    alter: null as ((response: FarmResponse) => unknown) | null,
    posts: [] as { at: number; body: string; request: CommandRequest }[],
    loads: 0,
    maxPending: 0,

    snapshot: (): FarmResponse => ({
      farmId: server.farmId,
      state: settleFarm(server.state, Date.now()),
      revision: server.revision,
      serverTime: Date.now(),
    }),
    /** Komenda z innej karty przeglądarki. */
    runElsewhere(command: Command) {
      server.state = run(server.state, command, Date.now());
      server.revision += 1;
    },
    /** W innej karcie zalogowało się konto z inną farmą. */
    switchAccount(revision: number) {
      server.farmId = FARM_B;
      server.state = { ...initialFarm, coins: 33 };
      server.revision = revision;
      done.clear();
    },
    handle({ commandId, farmId, revision, command }: CommandRequest): Response {
      const reject = (code: CommandRejection['code'], status: number) =>
        Response.json({ code, ...server.snapshot() }, { status });
      if (farmId !== undefined && farmId !== server.farmId) return reject('FARM_CHANGED', 409);
      if (!done.has(commandId)) {
        if (revision !== server.revision) return reject('STALE_REVISION', 409);
        const result = applyCommand(server.state, command, Date.now());
        if (!result.ok) return reject(result.error, 422);
        server.state = result.state;
        server.revision += 1;
        done.add(commandId);
      }
      const response = server.snapshot();
      return Response.json(server.alter ? server.alter(response) : response);
    },
    async respond(body: string, signal: AbortSignal | null | undefined): Promise<Response> {
      const request = commandRequestSchema.parse(JSON.parse(body));
      server.posts.push({ at: Date.now(), body, request });
      const fault = server.faults.shift();
      if (fault === 'down') throw new TypeError('fetch failed');
      if (typeof fault === 'object') {
        await delay(LATENCY);
        return Response.json(fault.body, { status: fault.status });
      }
      const response = server.handle(request);
      if (fault === 'hang') await aborted(signal);
      await delay(LATENCY);
      if (fault === 'lost') throw new TypeError('fetch failed');
      return response;
    },
    fetch: (async (input, init) => {
      const path = String(input);
      if (path === '/api/farm') {
        server.loads += 1;
        return Response.json(server.snapshot());
      }
      expect({ path, method: init?.method }).toEqual({ path: '/api/commands', method: 'POST' });
      pending += 1;
      server.maxPending = Math.max(server.maxPending, pending);
      try {
        return await server.respond(String(init?.body), init?.signal);
      } finally {
        pending -= 1;
      }
    }) as typeof fetch,
  };
  return server;
}

const delay = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const aborted = (signal: AbortSignal | null | undefined) =>
  new Promise<never>((_resolve, reject) => {
    signal?.addEventListener('abort', () => reject(signal.reason));
  });

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

const replace = vi.fn<(path: string) => void>();
let server: ReturnType<typeof createServer>;
let cleanups: (() => void)[];

/** Farma wczytana i uruchomiona, jak po wejściu do gry. */
async function openGame() {
  const store = createFarmStore();
  await store.getState().load();
  expect(store.getState().status).toBe('ready');
  const stop = store.getState().start();
  cleanups.push(stop);
  return { store, stop, get: store.getState };
}

const commandsOf = (farm: FarmState | null) => farm?.queue.actions.map(({ command }) => command);
const sentCommands = () => server.posts.map(({ request }) => request.command);
const goOnline = () => window.dispatchEvent(new Event('online'));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  replace.mockReset();
  server = createServer();
  cleanups = [];
  vi.stubGlobal('fetch', vi.fn(server.fetch));
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { replace } }));
  // Prawdziwy `AbortSignal.timeout` nie używa podstawionego zegara.
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), ms);
    return controller.signal;
  });
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('przewidywany wynik', () => {
  it('widać go od razu, zanim serwer odpowie, a potem zostaje stan serwera', async () => {
    const { get } = await openGame();
    expect(get().submit(CLEAR)).toBe(true);
    expect(get().farm).toEqual(run(initialFarm, CLEAR, T0));
    expect(get().outbox.map(({ command }) => command)).toEqual([CLEAR]);

    await pass(LATENCY);
    expect(get()).toMatchObject({ revision: 8, outbox: [], connection: 'ok', notice: null });
    expect(get().farm).toEqual(server.state);
  });

  it('komenda niezgodna z zasadami daje kod błędu i nie idzie do serwera', async () => {
    const { get } = await openGame();
    expect(get().submit({ type: 'till', ...GRASS })).toBe(false);
    expect(get()).toMatchObject({ notice: 'tileNotEmpty', outbox: [] });
    expect(get().farm).toEqual(initialFarm);
    await pass(MINUTE);
    expect(server.posts).toEqual([]);

    get().dismissNotice();
    expect(get().notice).toBeNull();
  });

  it('sprawdza komendę na przewidywanym stanie, a nie na ostatnim z serwera', async () => {
    const { get } = await openGame();
    get().submit(CLEAR);
    expect(get().submit(CLEAR)).toBe(false);
    expect(get().notice).toBe('tileBusy');
    expect(get().outbox).toHaveLength(1);
  });

  it('sprzedaży nie przyjmuje, dopóki nie zna cen rynku', async () => {
    const { get } = await openGame();
    expect(get().submit({ type: 'sell', cropId: 'grain', amount: 1 })).toBe(false);
    expect(get().outbox).toEqual([]);
    expect(get().farm).toEqual(initialFarm);
    await pass(MINUTE);
    expect(server.posts).toEqual([]);
  });

  it('przed wczytaniem farmy nic nie przyjmuje', async () => {
    const { submit } = createFarmStore().getState();
    expect(submit(CLEAR)).toBe(false);
    await pass(MINUTE);
    expect(server.posts).toEqual([]);
  });
});

describe('kolejność wysyłania', () => {
  it('komendy idą po jednej, każda z rewizją po poprzedniej i własnym commandId', async () => {
    const { get } = await openGame();
    const commands = [CLEAR, SOW, TILL];
    for (const command of commands) expect(get().submit(command)).toBe(true);
    expect(commandsOf(get().farm)).toEqual(commands);
    await pass(0);
    expect(sentCommands()).toEqual([CLEAR]);

    // Po potwierdzeniu pierwszej pozostałe są nadal widoczne.
    await pass(LATENCY);
    expect(get().revision).toBe(8);
    expect(commandsOf(get().farm)).toEqual(commands);

    await pass(2 * LATENCY);
    expect(sentCommands()).toEqual(commands);
    expect(server.posts.map(({ request }) => request.revision)).toEqual([7, 8, 9]);
    expect(new Set(server.posts.map(({ request }) => request.commandId)).size).toBe(3);
    expect(server.maxPending).toBe(1);
    expect(get()).toMatchObject({ revision: 10, outbox: [], notice: null });
    expect(commandsOf(server.state)).toEqual(commands);
  });

  it('komenda może korzystać ze skutków niepotwierdzonej jeszcze poprzedniej', async () => {
    server.state = {
      ...initialFarm,
      inventory: { ...initialFarm.inventory, seeds: { grain: 0, potato: 0, carrot: 0, tomato: 0 } },
    };
    const { get } = await openGame();
    expect(get().submit(BUY)).toBe(true);
    expect(get().submit(SOW)).toBe(true);
    await pass(2 * LATENCY);
    expect(get()).toMatchObject({ revision: 9, outbox: [], notice: null });
    expect(get().farm?.inventory.seeds.grain).toBe(0);
    expect(commandsOf(get().farm)).toEqual([SOW]);
  });
});

describe('odmowa serwera', () => {
  it('422 cofa wszystkie przewidywane komendy, pokazuje kod i nic nie ponawia', async () => {
    const { get } = await openGame();
    server.state = { ...initialFarm, energy: { value: 0, regenFrom: T0 } };
    get().submit(CLEAR);
    get().submit(TILL);
    await pass(LATENCY);
    expect(get()).toMatchObject({ notice: 'notEnoughEnergy', outbox: [], connection: 'ok' });
    expect(get().farm).toEqual(server.state);
    await pass(MINUTE);
    expect(sentCommands()).toEqual([CLEAR]);
  });

  it('409 przyjmuje stan i rewizję serwera, a następna komenda jest nowa', async () => {
    const { get } = await openGame();
    server.runElsewhere(TILL);
    server.runElsewhere(BUY);
    get().submit(CLEAR);
    get().submit(SOW);
    await pass(LATENCY);
    expect(get()).toMatchObject({ notice: 'STALE_REVISION', outbox: [], revision: 9 });
    expect(get().farm).toEqual(server.state);
    expect(commandsOf(get().farm)).toEqual([TILL]);
    await pass(30 * SECOND);
    expect(server.posts).toHaveLength(1);

    expect(get().submit(CLEAR)).toBe(true);
    await pass(LATENCY);
    const [first, second] = server.posts.map(({ request }) => request);
    expect(second).toMatchObject({ revision: 9, command: CLEAR });
    expect(second?.commandId).not.toBe(first?.commandId);
    expect(commandsOf(server.state)).toEqual([TILL, CLEAR]);
    expect(get()).toMatchObject({ revision: 10, outbox: [] });
  });
});

describe('zerwane połączenie', () => {
  const faults: [string, Fault][] = [
    ['żądanie nie dotarło', 'down'],
    ['odpowiedź przepadła', 'lost'],
    ['błąd serwera', { status: 500, body: { code: 'INTERNAL_ERROR' } }],
    ['strona błędu z serwera pośredniego', { status: 503, body: 'Service Unavailable' }],
  ];

  it.each(faults)('%s: ponawia tę samą kopertę i komenda działa raz', async (_name, fault) => {
    const { get } = await openGame();
    server.faults = [fault, fault];
    get().submit(BUY);
    const predicted = get().farm;
    await pass(LATENCY);
    expect(get().connection).toBe('retrying');
    expect(get().farm).toEqual(predicted);
    expect(get().outbox).toHaveLength(1);

    await pass(10 * SECOND);
    expect(server.posts).toHaveLength(3);
    expect(new Set(server.posts.map(({ body }) => body)).size).toBe(1);
    expect(get()).toMatchObject({ connection: 'ok', outbox: [], revision: 8 });
    expect(server.state.inventory.seeds.grain).toBe(2);
    expect(get().farm?.inventory.seeds.grain).toBe(2);
    expect(get().farm?.coins).toBe(server.state.coins);
  });

  it('brak odpowiedzi przez 15 s to zerwane połączenie', async () => {
    const { get } = await openGame();
    server.faults = ['hang'];
    get().submit(BUY);
    await pass(REQUEST_TIMEOUT - 1);
    expect(get().connection).toBe('ok');
    expect(server.posts).toHaveLength(1);
    await pass(1);
    expect(get().connection).toBe('retrying');
    await pass(SECOND + LATENCY);
    expect(server.posts[1]?.body).toBe(server.posts[0]?.body);
    expect(get()).toMatchObject({ connection: 'ok', outbox: [], revision: 8 });
    expect(server.state.inventory.seeds.grain).toBe(2);
  });

  it('przerwy rosną: 1, 2, 4 i dalej po 8 s, a po powrocie sieci liczą się od nowa', async () => {
    const { get } = await openGame();
    server.faults = Array.from({ length: 6 }, () => 'down' as const);
    get().submit(CLEAR);
    await pass(MINUTE);
    const gaps = () =>
      server.posts.slice(1).map(({ at }, index) => at - (server.posts[index]?.at ?? 0));
    expect(gaps()).toEqual([1, 2, 4, 8, 8, 8].map((seconds) => seconds * SECOND));

    server.posts = [];
    server.faults = ['down'];
    get().submit(TILL);
    await pass(5 * SECOND);
    expect(gaps()).toEqual([SECOND]);
  });

  it('w czasie ponawiania nie przyjmuje nowych komend, a potem znów tak', async () => {
    const { get } = await openGame();
    server.faults = ['down'];
    get().submit(CLEAR);
    await pass(0);
    expect(get().submit(TILL)).toBe(false);
    expect(get().outbox).toHaveLength(1);
    expect(commandsOf(get().farm)).toEqual([CLEAR]);
    await pass(SECOND + LATENCY);
    expect(get().submit(TILL)).toBe(true);
    await pass(LATENCY);
    expect(sentCommands()).toEqual([CLEAR, CLEAR, TILL]);
  });

  it('komendy czekające za ponawianą idą po niej, w kolejności', async () => {
    const { get } = await openGame();
    server.faults = ['lost'];
    get().submit(CLEAR);
    get().submit(TILL);
    await pass(LATENCY + SECOND + 2 * LATENCY);
    expect(sentCommands()).toEqual([CLEAR, CLEAR, TILL]);
    expect(get()).toMatchObject({ revision: 9, outbox: [], notice: null });
    expect(commandsOf(server.state)).toEqual([CLEAR, TILL]);
  });

  it.each([
    ['„Spróbuj teraz”', (store: ReturnType<typeof createFarmStore>) => store.getState().retryNow()],
    ['powrót sieci', () => goOnline()],
  ])('%s ponawia od razu i tylko raz', async (_name, retry) => {
    const { store, get } = await openGame();
    server.faults = ['down', 'down', 'down', 'hang'];
    get().submit(CLEAR);
    // Trzy nieudane próby: następna byłaby dopiero za 4 s.
    await pass(3 * SECOND);
    expect(server.posts).toHaveLength(3);
    retry(store);
    await pass(0);
    expect(server.posts).toHaveLength(4);
    // Próba trwa: ani stary zegar, ani kolejne kliknięcie nie wysyłają drugiej.
    retry(store);
    await pass(10 * SECOND);
    expect(server.posts).toHaveLength(4);
    expect(server.maxPending).toBe(1);
    expect(new Set(server.posts.map(({ body }) => body)).size).toBe(1);
  });

  it('bez nieudanej komendy ponowienie nic nie wysyła', async () => {
    const { get } = await openGame();
    get().retryNow();
    goOnline();
    await pass(MINUTE);
    expect(server.posts).toEqual([]);
  });

  it('powtórka wykonanej komendy po zmianach z innej karty: przyjmuje nowszy stan', async () => {
    const { get } = await openGame();
    server.faults = ['lost'];
    get().submit(CLEAR);
    await pass(LATENCY);
    server.runElsewhere(BUY);
    await pass(SECOND + LATENCY);
    expect(get()).toMatchObject({ revision: 9, outbox: [], notice: null, connection: 'ok' });
    expect(get().farm?.inventory.seeds.grain).toBe(2);
    expect(commandsOf(get().farm)).toEqual([CLEAR]);
  });

  it('a komendy czekające za nią przepadają z komunikatem', async () => {
    const { get } = await openGame();
    server.faults = ['lost'];
    get().submit(CLEAR);
    get().submit(TILL);
    await pass(LATENCY);
    server.runElsewhere(BUY);
    await pass(MINUTE);
    expect(get()).toMatchObject({ revision: 9, outbox: [], notice: 'STALE_REVISION' });
    expect(sentCommands()).toEqual([CLEAR, CLEAR]);
    expect(commandsOf(get().farm)).toEqual([CLEAR]);
  });
});

describe('upływ czasu z niepotwierdzonymi komendami', () => {
  it.each<[string, Fault[]]>([
    ['bez sieci', Array.from({ length: 200 }, () => 'down' as const)],
    ['gdy serwer milczy', Array.from({ length: 200 }, () => 'hang' as const)],
  ])('%s zbiór nigdy się nie kończy', async (_name, serverFaults) => {
    const { get } = await openGame();
    server.faults = serverFaults;
    get().submit(HARVEST);
    await pass(10 * MINUTE);
    const { farm, now } = get();
    expect(now).toBeGreaterThanOrEqual(T0 + 9 * MINUTE);
    expect(commandsOf(farm)).toEqual([HARVEST]);
    expect(farm?.inventory.products.grain).toBe(1);
    expect(farm?.xp).toBe(0);
    expect(farm?.objects).toEqual(initialFarm.objects);
  });

  it('potwierdzona czynność kończy się bez sieci, a niepotwierdzona za nią nie', async () => {
    const { get } = await openGame();
    get().submit(CLEAR);
    await pass(LATENCY);
    server.faults = Array.from({ length: 200 }, () => 'down' as const);
    get().submit(TILL);
    await pass(30 * MINUTE);
    expect(commandsOf(get().farm)).toEqual([TILL]);
    expect(get().farm?.objects.map(({ id }) => id)).toEqual([2, 3]);
  });

  it('`objects` zmienia się tylko wtedy, gdy kończy się czynność', async () => {
    const { get } = await openGame();
    get().submit(CLEAR);
    await pass(LATENCY);
    server.faults = Array.from({ length: 200 }, () => 'down' as const);
    const before = get().farm?.objects;
    get().submit(TILL);
    await pass(5 * SECOND);
    expect(get().farm?.objects).toBe(before);
    await pass(2 * MINUTE);
    const cleared = get().farm?.objects;
    expect(cleared).not.toBe(before);
    await pass(5 * SECOND);
    expect(get().farm?.objects).toBe(cleared);
  });

  it('skończona czynność zmienia mapę, a następna rusza sama, bez żądań', async () => {
    const { get } = await openGame();
    get().submit(CLEAR);
    get().submit(TILL);
    await pass(2 * LATENCY);
    const requests = server.posts.length + server.loads;
    // Zegar gry spóźnia się o drogę odpowiedzi, a odświeża się co sekundę.
    await pass(2 * MINUTE + 2 * SECOND);
    const { farm } = get();
    expect(farm?.objects.map(({ id }) => id)).toEqual([2, 3]);
    expect(commandsOf(farm)).toEqual([TILL]);
    // Od końca czyszczenia, a nie od odświeżenia, które go zauważyło.
    expect(farm?.queue.startedAt).toBe(T0 + 2 * MINUTE);

    await pass(5 * MINUTE);
    expect(get().farm?.objects.at(-1)).toMatchObject({ type: 'bed', ...EMPTY });
    expect(get().farm?.queue.actions).toEqual([]);
    expect(server.posts.length + server.loads).toBe(requests);
  });
});

describe('start', () => {
  it('sprzątanie zatrzymuje zegar i ponowienia, a ponowny start działa', async () => {
    const { get, stop } = await openGame();
    await pass(3 * SECOND);
    expect(get().now).toBe(T0 + 3 * SECOND);
    server.faults = ['down'];
    get().submit(CLEAR);
    await pass(0);
    stop();
    const { now } = get();
    goOnline();
    await pass(MINUTE);
    expect(get().now).toBe(now);
    expect(server.posts).toHaveLength(1);

    cleanups.push(get().start());
    await pass(2 * SECOND);
    expect(get().now).toBeGreaterThan(now);
  });
});

describe('odpowiedzi, po których nie ma czego ponawiać', () => {
  it.each([
    [400, 'INVALID_REQUEST'],
    [413, 'PAYLOAD_TOO_LARGE'],
  ])('%i: porzuca komendy, wczytuje farmę od nowa i pokazuje kod', async (status, code) => {
    const { get } = await openGame();
    server.faults = [{ status, body: { code } }];
    get().submit(CLEAR);
    get().submit(TILL);
    await pass(MINUTE);
    expect(server.loads).toBe(2);
    expect(server.posts).toHaveLength(1);
    expect(get()).toMatchObject({ status: 'ready', outbox: [], notice: code, connection: 'ok' });
    expect(get().farm?.queue.actions).toEqual([]);
  });

  it('niepoprawny stan w odpowiedzi: wczytuje farmę od nowa zamiast go pokazać', async () => {
    const { get } = await openGame();
    server.alter = (response) => ({ ...response, state: { ...response.state, coins: -1 } });
    get().submit(CLEAR);
    await pass(30 * SECOND);
    expect(server.loads).toBe(2);
    expect(server.posts).toHaveLength(1);
    expect(get()).toMatchObject({ status: 'ready', outbox: [], revision: 8 });
    expect(get().notice).not.toBeNull();
    expect(get().farm?.coins).toBe(server.state.coins);
  });

  it('wygasła sesja prowadzi do logowania i nic już nie wysyła', async () => {
    const { get } = await openGame();
    server.faults = [{ status: 401, body: { code: 'UNAUTHORIZED' } }];
    get().submit(CLEAR);
    get().submit(TILL);
    await pass(MINUTE);
    expect(replace.mock.calls).toEqual([['/login']]);
    expect(server.posts).toHaveLength(1);
  });
});

describe('otwarte okno a nowa farma', () => {
  it('zostaje po zwykłym zakupie i po odrzuconej komendzie', async () => {
    const { get } = await openGame();
    get().setWindow('shop');
    get().submit({ type: 'buySeeds', cropId: 'grain' });
    await pass(LATENCY);
    expect(get()).toMatchObject({ openWindow: 'shop', outbox: [] });
    server.faults = [{ status: 422, body: { code: 'notEnoughCoins', ...server.snapshot() } }];
    get().submit({ type: 'buySeeds', cropId: 'grain' });
    await pass(LATENCY);
    expect(get()).toMatchObject({ openWindow: 'shop', notice: 'notEnoughCoins' });
  });

  it('zamyka się, gdy farma znika na czas ponownego wczytania', async () => {
    const { get } = await openGame();
    get().setWindow('shop');
    server.faults = [{ status: 400, body: { code: 'INVALID_REQUEST' } }];
    get().submit({ type: 'buySeeds', cropId: 'grain' });
    await pass(MINUTE);
    expect(get()).toMatchObject({ status: 'ready', openWindow: null });
  });

  it('zamyka się, gdy przychodzi farma innego konta', async () => {
    const { get } = await openGame();
    get().setWindow('shop');
    server.switchAccount(0);
    get().applySnapshot(server.snapshot());
    expect(get()).toMatchObject({ farmId: FARM_B, openWindow: null });
  });
});

describe('inne konto w innej karcie', () => {
  /** Widać tylko farmę B, a poprzednie konto nic po sobie nie zostawiło. */
  const expectFarmB = (get: ReturnType<typeof createFarmStore>['getState'], revision: number) => {
    expect(get()).toMatchObject({
      status: 'ready',
      farmId: FARM_B,
      revision,
      outbox: [],
      connection: 'ok',
      notice: 'FARM_CHANGED',
      selectedTile: null,
    });
    expect(get().farm).toEqual(settleFarm(server.state, get().now));
    expect(get().farm?.queue.actions).toEqual([]);
  };

  it.each([
    ['niższą', 0],
    ['tą samą', 7],
    ['wyższą', 20],
  ])('farma z %s rewizją zastępuje starą, a jej komendy nie działają', async (_name, revision) => {
    const { get } = await openGame();
    get().selectTile(GRASS);
    server.switchAccount(revision);
    get().submit(CLEAR);
    get().submit(TILL);
    await pass(MINUTE);
    expectFarmB(get, revision);
    expect(server.revision).toBe(revision);
    expect(server.posts).toHaveLength(1);

    // Następna komenda dotyczy już nowej farmy.
    expect(get().submit(CLEAR)).toBe(true);
    await pass(LATENCY);
    expect(server.posts[1]?.request).toMatchObject({ farmId: FARM_B, revision });
    expect(get()).toMatchObject({ revision: revision + 1, notice: null });
  });

  it('zamrożona powtórka niesie starą farmę i nic nie robi na nowej', async () => {
    const { get } = await openGame();
    server.faults = ['lost'];
    get().submit(BUY);
    await pass(LATENCY);
    expect(get().connection).toBe('retrying');
    server.switchAccount(7);
    await pass(MINUTE);
    expect(server.posts).toHaveLength(2);
    expect(server.posts[1]?.body).toBe(server.posts[0]?.body);
    expect(server.posts[0]?.request.farmId).toBe(FARM_A);
    expectFarmB(get, 7);
    expect(server.state.coins).toBe(33);
  });

  it.each([
    ['spóźniona odpowiedź farmy A', true],
    ['brak odpowiedzi', false],
  ])('odczyt farmy B w czasie wysyłania unieważnia komendę: %s', async (_name, answered) => {
    const { get } = await openGame();
    const late = { ...server.snapshot(), revision: 8 };
    server.faults = [answered ? { status: 200, body: late } : 'hang'];
    get().submit(CLEAR);
    await pass(0);
    server.switchAccount(0);
    get().applySnapshot(server.snapshot());
    expectFarmB(get, 0);
    await pass(MINUTE);
    expectFarmB(get, 0);
    expect(server.posts).toHaveLength(1);
    expect(get().submit(CLEAR)).toBe(true);
  });

  it('zmiana w czasie ponownego wczytania też jest zauważona', async () => {
    const { get } = await openGame();
    server.faults = [{ status: 400, body: { code: 'INVALID_REQUEST' } }];
    get().submit(CLEAR);
    server.switchAccount(0);
    await pass(MINUTE);
    expectFarmB(get, 0);
  });
});

describe('starsza rewizja', () => {
  it('odmowa z niższą rewizją tej samej farmy jest przyjmowana', async () => {
    const { get } = await openGame();
    server.revision = 3;
    get().submit(CLEAR);
    await pass(LATENCY);
    expect(get()).toMatchObject({ revision: 3, notice: 'STALE_REVISION', outbox: [] });
    expect(get().submit(CLEAR)).toBe(true);
    await pass(LATENCY);
    expect(get()).toMatchObject({ revision: 4, notice: null });
  });

  it('spóźniona odpowiedź nie cofa gry', async () => {
    const { get } = await openGame();
    const old = server.snapshot();
    get().submit(CLEAR);
    await pass(LATENCY);
    get().applySnapshot(old);
    expect(get().revision).toBe(8);
    expect(commandsOf(get().farm)).toEqual([CLEAR]);
  });

  it('ta sama rewizja jest przyjmowana: to ten sam stan z nowszym czasem', async () => {
    const { get } = await openGame();
    get().submit(CLEAR);
    await pass(LATENCY);
    await pass(3 * MINUTE);
    get().applySnapshot(server.snapshot());
    expect(get()).toMatchObject({ revision: 8, now: Date.now() });
    expect(get().farm?.queue.actions).toEqual([]);
  });
});
