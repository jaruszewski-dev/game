import type { Command, FarmState } from '@osada/game-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createMarketServer,
  FARM_A,
  FARM_B,
  type Fault,
  farmWith,
  HOUR,
  LATENCY,
  type MarketServer,
  MINUTE,
  mockAbortTimeout,
  SECOND,
  T0,
} from '../../test/market-server';
import { createFarmStore, type FarmStore } from './farm-store';

// Kwoty policzone ręcznie z docs/specs/04-ekonomia.md, sekcja „Rynek”.

const SELL_5: Command = { type: 'sell', cropId: 'grain', amount: 5 };
const SELL_TOMATO: Command = { type: 'sell', cropId: 'tomato', amount: 1 };
const BUY: Command = { type: 'buySeeds', cropId: 'grain' };

/** Zboże po 24 zamiast 20: 5 sztuk to 24 + 23 + 22 + 21 + 20 = 110 monet zamiast 90. */
const DEARER = { grain: 24_000, potato: 20_000, carrot: 20_000, tomato: 20_000 };

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

const replace = vi.fn<(path: string) => void>();
let server: MarketServer;
let cleanups: (() => void)[];

/** Farma wczytana i uruchomiona, jak po wejściu do gry; jeszcze bez cen. */
async function openGame(farm: FarmState = farmWith({ grain: 12, tomato: 2 })) {
  server = createMarketServer(farm);
  vi.stubGlobal('fetch', vi.fn(server.fetch));
  const store = createFarmStore();
  await store.getState().load();
  expect(store.getState().status).toBe('ready');
  cleanups.push(store.getState().start());
  return { store, get: store.getState };
}

/** Odpowiedź `loadMarket` po czasie potrzebnym na jedno udane żądanie. */
async function quote(get: () => FarmStore) {
  const loading = get().loadMarket();
  await pass(LATENCY);
  return loading;
}

async function openMarket(farm?: FarmState) {
  const game = await openGame(farm);
  game.get().setWindow('market');
  expect(await quote(game.get)).toBe(true);
  return game;
}

const grainFactor = (get: () => FarmStore) => get().market?.crops.grain.factor;
const sentCommands = () => server.posts.map(({ request }) => request.command);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  replace.mockReset();
  cleanups = [];
  vi.stubGlobal('window', Object.assign(new EventTarget(), { location: { replace } }));
  mockAbortTimeout();
});

afterEach(() => {
  for (const cleanup of cleanups) cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('sprzedaż: wysyłanie', () => {
  it('nie zmienia monet ani plonów, dopóki serwer nie odpowie', async () => {
    const { get } = await openMarket();
    const { farm } = get();
    expect(get().submit(SELL_5)).toBe(true);
    expect(get().farm).toEqual(farm);
    expect(get()).toMatchObject({ lastSale: null, notice: null });
    expect(get().outbox).toMatchObject([{ command: SELL_5, expectedCoins: 90 }]);

    await pass(LATENCY);
    expect(get()).toMatchObject({
      revision: 8,
      outbox: [],
      notice: null,
      lastSale: { cropId: 'grain', amount: 5, coins: 90, expectedCoins: 90 },
    });
    expect(get().farm).toMatchObject({ coins: 140, inventory: { products: { grain: 7 } } });
  });

  it('koperta ma tylko pola z kontraktu: serwer odrzuca nadmiarowe', async () => {
    const { get } = await openMarket();
    get().submit(SELL_5);
    await pass(LATENCY);
    expect(server.posts).toHaveLength(1);
    const { commandId, ...rest } = server.posts[0]?.request ?? {};
    expect(commandId).toEqual(expect.any(String));
    expect(rest).toEqual({ farmId: FARM_A, revision: 7, command: SELL_5 });
    expect(get().notice).toBeNull();
  });

  it('oczekiwana kwota uwzględnia nasycenie: 3 sztuki wcześniej, więc 17+16+15+15+15', async () => {
    const { get } = await openMarket(farmWith({ grain: 12 }, { saturated: { grain: 3 } }));
    get().submit(SELL_5);
    expect(get().outbox[0]?.expectedCoins).toBe(78);
    await pass(LATENCY);
    expect(get().lastSale).toMatchObject({ coins: 78, expectedCoins: 78 });
  });

  it('cena zmieniona przed sprzedażą: wynik ma kwotę serwera i oczekiwaną, rynek nową', async () => {
    const { get } = await openMarket();
    server.factors = DEARER;
    get().submit(SELL_5);
    await pass(LATENCY);
    expect(get().lastSale).toEqual({ cropId: 'grain', amount: 5, coins: 110, expectedCoins: 90 });
    expect(get().farm?.coins).toBe(160);
    expect(grainFactor(get)).toBe(24_000);
  });

  it('wynik, stan i rynek zmieniają się naraz', async () => {
    const { store, get } = await openMarket();
    server.factors = DEARER;
    get().submit(SELL_5);
    const seen: { earned: unknown; factor: unknown; waiting: number }[] = [];
    store.subscribe(({ farm, lastSale, market, outbox }) => {
      if (farm?.coins === 50 && !lastSale && outbox.length > 0) return;
      const factor = market?.crops.grain.factor;
      seen.push({ earned: lastSale?.coins, factor, waiting: outbox.length });
    });
    await pass(LATENCY);
    expect(seen).not.toHaveLength(0);
    for (const update of seen) expect(update).toEqual({ earned: 110, factor: 24_000, waiting: 0 });
  });

  it('następna sprzedaż czyści poprzedni wynik i liczy się po niższej cenie', async () => {
    const { get } = await openMarket();
    get().submit(SELL_5);
    await pass(LATENCY);
    // Po 5 sztukach zboże kosztuje 15, czyli cenę minimalną.
    expect(get().submit({ type: 'sell', cropId: 'grain', amount: 2 })).toBe(true);
    expect(get().lastSale).toBeNull();
    await pass(LATENCY);
    expect(get().lastSale).toMatchObject({ amount: 2, coins: 30, expectedCoins: 30 });
    expect(get().farm?.coins).toBe(170);
  });
});

describe('sprzedaż: kiedy jej nie przyjmuje', () => {
  it('ponad zapas: komunikat, bez żądania, a ogromna liczba nie zawiesza gry', async () => {
    const { get } = await openMarket();
    for (const amount of [13, 1_000_000_000_000]) {
      expect(get().submit({ type: 'sell', cropId: 'grain', amount })).toBe(false);
      expect(get()).toMatchObject({ notice: 'notEnoughProducts', outbox: [] });
    }
    await pass(MINUTE);
    expect(server.posts).toEqual([]);
  });

  it('druga sprzedaż czeka na wynik pierwszej, także innej uprawy', async () => {
    const { get } = await openMarket();
    expect(get().submit(SELL_5)).toBe(true);
    expect(get().submit(SELL_5)).toBe(false);
    expect(get().submit(SELL_TOMATO)).toBe(false);
    expect(get().outbox).toHaveLength(1);
    await pass(LATENCY);
    expect(sentCommands()).toEqual([SELL_5]);
    expect(get().submit(SELL_TOMATO)).toBe(true);
    await pass(LATENCY);
    expect(get().lastSale).toMatchObject({ cropId: 'tomato', coins: 45 });
  });

  it('druga sprzedaż jest odrzucana też wtedy, gdy pierwsza stoi za zakupem', async () => {
    const { get } = await openMarket();
    expect(get().submit(BUY)).toBe(true);
    expect(get().submit(SELL_5)).toBe(true);
    expect(get().submit(SELL_TOMATO)).toBe(false);
    await pass(2 * LATENCY);
    expect(sentCommands()).toEqual([BUY, SELL_5]);
    expect(get().farm?.coins).toBe(50 - 15 + 90);
  });

  it('cena ważna do końca godziny, potem sprzedaż czeka na nową', async () => {
    const { get } = await openMarket();
    await pass(HOUR - 2 * SECOND);
    expect(get().submit(SELL_TOMATO)).toBe(true);
    await pass(LATENCY);
    expect(get().lastSale).toMatchObject({ coins: 45 });

    await pass(3 * SECOND);
    expect(get().submit(SELL_TOMATO)).toBe(false);
    expect(get().outbox).toEqual([]);
    await pass(MINUTE);
    expect(server.posts).toHaveLength(1);
  });
});

describe('sprzedaż: zerwane połączenie', () => {
  it('odpowiedź przepadła: ta sama koperta, jedna sprzedaż, pierwotna zapłata', async () => {
    const { get } = await openMarket();
    server.commandFaults = ['lost'];
    get().submit(SELL_5);
    await pass(LATENCY);
    expect(get()).toMatchObject({ connection: 'retrying', lastSale: null });
    expect(get().farm?.coins).toBe(50);
    // Zanim powtórka dotrze, ceny są już inne.
    server.factors = DEARER;
    await pass(SECOND + LATENCY);
    expect(server.posts).toHaveLength(2);
    expect(server.posts[1]?.body).toBe(server.posts[0]?.body);
    expect(get()).toMatchObject({
      connection: 'ok',
      outbox: [],
      lastSale: { cropId: 'grain', amount: 5, coins: 90, expectedCoins: 90 },
    });
    expect(get().farm).toMatchObject({ coins: 140, inventory: { products: { grain: 7 } } });
    expect(server.state.coins).toBe(140);
    expect(grainFactor(get)).toBe(24_000);
  });

  it('żądanie nie dotarło przed zmianą ceny: zapłata po nowej, oczekiwana po starej', async () => {
    const { get } = await openMarket();
    server.commandFaults = ['down'];
    get().submit(SELL_5);
    await pass(0);
    server.factors = DEARER;
    await pass(SECOND + LATENCY);
    expect(get().lastSale).toMatchObject({ coins: 110, expectedCoins: 90 });
  });

  it('spóźniona odpowiedź, gdy znamy już nowszy stan: wynik nie przepada', async () => {
    const { get } = await openMarket();
    server.commandFaults = [{ delay: 500 }];
    server.factors = DEARER;
    get().submit(SELL_5);
    await pass(100);
    server.runElsewhere(BUY);
    get().applySnapshot(server.snapshot());
    expect(get().revision).toBe(9);
    await pass(400);
    expect(get()).toMatchObject({
      revision: 9,
      outbox: [],
      lastSale: { cropId: 'grain', amount: 5, coins: 110, expectedCoins: 90 },
    });
    expect(grainFactor(get)).toBe(24_000);
    expect(get().farm?.coins).toBe(50 + 110 - 15);
  });
});

describe('sprzedaż: odmowa serwera', () => {
  it('422: kolejka przepada, zostaje komunikat i stan serwera, okno jest otwarte', async () => {
    const { get } = await openMarket();
    server.state = farmWith({ grain: 3 });
    get().submit(SELL_5);
    get().submit(BUY);
    await pass(LATENCY);
    expect(get()).toMatchObject({
      notice: 'notEnoughProducts',
      outbox: [],
      connection: 'ok',
      lastSale: null,
      openWindow: 'market',
    });
    expect(get().farm).toMatchObject({ coins: 50, inventory: { products: { grain: 3 } } });
    await pass(MINUTE);
    expect(server.posts).toHaveLength(1);
  });

  it('409: przyjmuje stan z innej karty, niczego nie ponawia, a potem sprzedaje', async () => {
    const { get } = await openMarket();
    server.runElsewhere(BUY);
    get().submit(SELL_5);
    await pass(LATENCY);
    expect(get()).toMatchObject({
      notice: 'STALE_REVISION',
      outbox: [],
      revision: 8,
      lastSale: null,
      openWindow: 'market',
    });
    expect(get().farm?.coins).toBe(35);
    await pass(30 * SECOND);
    expect(server.posts).toHaveLength(1);
    expect(get().submit(SELL_5)).toBe(true);
    await pass(LATENCY);
    expect(get()).toMatchObject({ notice: null, lastSale: { coins: 90 } });
  });

  it('inne konto: czyści rynek, wynik i okno, niczego nie sprzedaje', async () => {
    const { get } = await openMarket();
    get().submit(SELL_TOMATO);
    await pass(LATENCY);
    expect(get().lastSale).not.toBeNull();
    server.switchAccount(farmWith({ grain: 9 }, { coins: 33 }));
    get().applySnapshot(server.snapshot());
    expect(get()).toMatchObject({
      farmId: FARM_B,
      notice: 'FARM_CHANGED',
      market: null,
      lastSale: null,
      openWindow: null,
    });
  });

  it('sprzedaż wysłana po zmianie konta nie działa na nowej farmie', async () => {
    const { get } = await openMarket();
    server.switchAccount(farmWith({ grain: 9 }, { coins: 33 }));
    get().submit(SELL_5);
    await pass(MINUTE);
    expect(get()).toMatchObject({
      farmId: FARM_B,
      notice: 'FARM_CHANGED',
      market: null,
      lastSale: null,
      outbox: [],
    });
    expect(server.state).toMatchObject({ coins: 33, inventory: { products: { grain: 9 } } });
  });

  it('wynik sprzedaży z poprzedniego konta nie pojawia się na nowym', async () => {
    const { get } = await openMarket();
    server.commandFaults = [{ delay: 500 }];
    get().submit(SELL_5);
    await pass(100);
    server.switchAccount(farmWith({ grain: 9 }, { coins: 33 }));
    get().applySnapshot(server.snapshot());
    await pass(MINUTE);
    expect(get()).toMatchObject({ farmId: FARM_B, lastSale: null, market: null });
    expect(get().farm?.coins).toBe(33);
  });
});

describe('zakup po sprzedaży', () => {
  it('czeka w kolejce za nią i liczy się na monetach sprzed sprzedaży', async () => {
    const { get } = await openMarket();
    get().submit(SELL_5);
    expect(get().submit(BUY)).toBe(true);
    expect(get().farm).toMatchObject({
      coins: 35,
      inventory: { seeds: { grain: 1 }, products: { grain: 12 } },
    });
    await pass(LATENCY);
    expect(get().farm).toMatchObject({
      coins: 125,
      inventory: { seeds: { grain: 1 }, products: { grain: 7 } },
    });
    await pass(LATENCY);
    expect(sentCommands()).toEqual([SELL_5, BUY]);
    expect(get()).toMatchObject({ outbox: [], notice: null, lastSale: { coins: 90 } });
    expect(get().farm).toEqual(server.state);
  });

  it('od zera monet: przed wynikiem odmowa, po nim nasiono z zarobionych', async () => {
    const { get } = await openMarket(farmWith({ grain: 1 }, { coins: 0 }));
    get().submit({ type: 'sell', cropId: 'grain', amount: 1 });
    expect(get().submit(BUY)).toBe(false);
    expect(get().notice).toBe('notEnoughCoins');
    await pass(LATENCY);
    expect(get().farm?.coins).toBe(20);
    expect(get().submit(BUY)).toBe(true);
    await pass(LATENCY);
    expect(server.state).toMatchObject({ coins: 5, inventory: { seeds: { grain: 1 } } });
  });
});

describe('ceny', () => {
  it('pobiera rynek z chwilą notowania i nowszy stan farmy', async () => {
    const { get } = await openGame();
    expect(get().market).toBeNull();
    server.runElsewhere(BUY);
    await pass(5 * SECOND);
    expect(await quote(get)).toBe(true);
    expect(get().market).toEqual({ ...server.market(), quotedAt: T0 + 5 * SECOND });
    expect(get()).toMatchObject({ revision: 8, farm: { coins: 35 } });
  });

  it('z niepotwierdzoną komendą bierze sam rynek: zakup nie liczy się dwa razy', async () => {
    const { get } = await openGame();
    server.commandFaults = [{ delay: 500 }];
    get().submit(BUY);
    await pass(100);
    // Serwer już kupił, ale gracz nie dostał jeszcze odpowiedzi.
    expect(await quote(get)).toBe(true);
    expect(get()).toMatchObject({ revision: 7, farm: { coins: 35 } });
    expect(get().outbox).toHaveLength(1);
    expect(grainFactor(get)).toBe(20_000);
    await pass(500);
    expect(get()).toMatchObject({ revision: 8, outbox: [], notice: null, farm: { coins: 35 } });
  });

  it('farmę innego konta przyjmuje zawsze, także z niepotwierdzoną komendą', async () => {
    const { get } = await openMarket();
    server.commandFaults = ['hang'];
    get().submit(BUY);
    await pass(0);
    server.switchAccount(farmWith({ grain: 9 }, { coins: 33 }));
    await quote(get);
    expect(get()).toMatchObject({
      farmId: FARM_B,
      notice: 'FARM_CHANGED',
      outbox: [],
      openWindow: null,
      farm: { coins: 33 },
    });
  });

  it('pomija odpowiedź, jeśli w czasie żądania zmieniła się farma', async () => {
    const { get } = await openGame();
    server.quoteFaults = [{ delay: 500 }];
    const loading = get().loadMarket();
    await pass(100);
    server.switchAccount(farmWith({ grain: 9 }, { coins: 33 }));
    get().applySnapshot(server.snapshot());
    get().dismissNotice();
    await pass(400);
    expect(await loading).toBe(false);
    expect(get()).toMatchObject({ farmId: FARM_B, market: null, notice: null });
    expect(get().farm?.coins).toBe(33);
  });

  it('nowsze ceny zastępują starsze', async () => {
    const { get } = await openMarket();
    server.factors = DEARER;
    await pass(HOUR);
    expect(await quote(get)).toBe(true);
    expect(grainFactor(get)).toBe(24_000);
    expect(get().market?.nextChangeAt).toBe(T0 + 2 * HOUR);
    expect(get().submit(SELL_5)).toBe(true);
    expect(get().outbox[0]?.expectedCoins).toBe(110);
  });

  it('spóźnione starsze ceny nie zastępują cen ze sprzedaży', async () => {
    const { get } = await openMarket();
    server.quoteFaults = [{ delay: 500 }];
    const loading = get().loadMarket();
    await pass(SECOND / 10);
    server.factors = DEARER;
    get().submit(SELL_5);
    await pass(LATENCY);
    expect(grainFactor(get)).toBe(24_000);
    const { market } = get();
    await pass(500);
    expect(await loading).toBe(true);
    expect(get().market).toEqual(market);
    expect(get()).toMatchObject({ revision: 8, lastSale: { coins: 110 }, farm: { coins: 160 } });
  });

  it('spóźniona sprzedaż nie cofa nowszych cen, ale pokazuje wynik', async () => {
    const { get } = await openMarket();
    server.commandFaults = [{ delay: 500 }];
    get().submit(SELL_5);
    await pass(100);
    server.factors = DEARER;
    await quote(get);
    expect(grainFactor(get)).toBe(24_000);
    await pass(500);
    expect(grainFactor(get)).toBe(24_000);
    expect(get()).toMatchObject({ outbox: [], lastSale: { coins: 90 }, farm: { coins: 140 } });
  });

  it('jedno żądanie naraz', async () => {
    const { get } = await openGame();
    const calls = [get().loadMarket(), get().loadMarket(), get().loadMarket()];
    await pass(LATENCY);
    await Promise.all(calls);
    expect(server.quotes).toHaveLength(1);
    expect(get().market).not.toBeNull();
    // Po odpowiedzi można pytać znowu.
    await quote(get);
    expect(server.quotes).toHaveLength(2);
  });

  it.each<[string, Fault]>([
    ['żądanie nie dotarło', 'down'],
    ['błąd serwera', { status: 500 }],
    ['serwer milczy', 'hang'],
  ])('%s: `false`, poprzednie ceny zostają, następna próba działa', async (_name, fault) => {
    const { get } = await openMarket();
    const { market, farm } = get();
    server.quoteFaults = [fault];
    const loading = get().loadMarket();
    await pass(MINUTE);
    expect(await loading).toBe(false);
    expect(get()).toMatchObject({ market, status: 'ready', farmId: FARM_A });
    expect(get().farm?.coins).toBe(farm?.coins);
    expect(await quote(get)).toBe(true);
  });

  it('nieważne już notowanie to `false` i nie pozwala sprzedawać', async () => {
    const { get } = await openGame();
    server.quotesExpired = true;
    expect(await quote(get)).toBe(false);
    expect(get().submit(SELL_5)).toBe(false);
    server.quotesExpired = false;
    expect(await quote(get)).toBe(true);
    expect(get().submit(SELL_5)).toBe(true);
  });

  it('wygasła sesja prowadzi do logowania', async () => {
    const { get } = await openGame();
    server.quoteFaults = [{ status: 401 }];
    void get().loadMarket();
    await pass(LATENCY);
    expect(replace.mock.calls).toEqual([['/login']]);
  });
});
