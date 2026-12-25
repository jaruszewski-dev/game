// @vitest-environment jsdom
import type { FarmState } from '@osada/game-core';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createMarketServer,
  farmWith,
  HOUR,
  LATENCY,
  type MarketServer,
  MINUTE,
  mockAbortTimeout,
  SECOND,
  T0,
} from '../../../test/market-server';
import { messages } from '../../messages';
import { createFarmStore, type FarmStoreApi, FarmStoreContext } from '../farm-store';
import { Hud } from './hud';

// Kwoty policzone ręcznie z docs/specs/04-ekonomia.md, sekcja „Rynek”.

/** Zegar gracza się spieszy, więc bez poprawki ceny traciłyby ważność za wcześnie. */
const CLOCK_SKEW = 20 * MINUTE;

const TEXTS = {
  pl: {
    open: 'Rynek',
    shop: 'Sklep',
    close: /^Zamknij/,
    crops: ['Zboże', 'Ziemniaki', 'Marchew', 'Pomidory'],
    price: /Cena:\s*(\d+|…)/,
    owned: (count: number) => `Masz: ${count}`,
    nothing: 'Nic do sprzedania',
    sell: /^Sprzedaj/,
    retry: 'Spróbuj ponownie',
    trends: {
      up: 'W górę od poprzedniej godziny',
      down: 'W dół od poprzedniej godziny',
      same: 'Bez zmian od poprzedniej godziny',
    },
    sold: 'Sprzedano 5 × Zboże za 90 monet.',
    changed: 'Cena zmieniła się przed sprzedażą: 110 monet zamiast 90. Cena teraz: 19.',
  },
  en: {
    open: 'Market',
    shop: 'Shop',
    close: /^Close/,
    crops: ['Grain', 'Potatoes', 'Carrots', 'Tomatoes'],
    price: /Price:\s*(\d+|…)/,
    owned: (count: number) => `You have: ${count}`,
    nothing: 'Nothing to sell',
    sell: /^Sell/,
    retry: 'Try again',
    trends: {
      up: 'Up since the previous hour',
      down: 'Down since the previous hour',
      same: 'Unchanged since the previous hour',
    },
    sold: 'Sold 5 × Grain for 90 coins.',
    changed: 'The price changed before the sale: 110 coins instead of 90. Price now: 19.',
  },
};
type Locale = keyof typeof TEXTS;
const pl = TEXTS.pl;
const [GRAIN, POTATO, CARROT, TOMATO] = [0, 1, 2, 3];
const ALL = [GRAIN, POTATO, CARROT, TOMATO];

/** Zboże po 24 zamiast 20: 5 sztuk to 110 monet zamiast 90, a szósta kosztowałaby 19. */
const DEARER = { grain: 24_000, potato: 20_000, carrot: 20_000, tomato: 20_000 };

let server: MarketServer;
let cleanups: (() => void)[];
let visibility: DocumentVisibilityState;

/** Małymi krokami, bo `act` pokazuje zmiany i uruchamia efekty dopiero na końcu. */
async function pass(ms: number) {
  const step = ms > MINUTE ? SECOND : LATENCY;
  let left = ms;
  do {
    const next = Math.min(step, left);
    await act(() => vi.advanceTimersByTimeAsync(next));
    left -= next;
  } while (left > 0);
}

/** Ustawia zegary na tyle przed zmianą cen; wywołaj przed otwarciem gry. */
const startBeforeChange = (ms: number) => vi.setSystemTime(T0 + CLOCK_SKEW + HOUR - ms);

const openButton = (locale: Locale = 'pl') =>
  screen.getByRole('button', { name: TEXTS[locale].open });
const dialog = (locale: Locale = 'pl') => screen.getByRole('dialog', { name: TEXTS[locale].open });

/** Klik myszą w przeglądarce ustawia fokus na przycisku; `fireEvent` nie. */
function clickOpen(locale: Locale = 'pl') {
  openButton(locale).focus();
  fireEvent.click(openButton(locale));
}

/** HUD z prawdziwym magazynem i uruchomioną grą; rynek jeszcze zamknięty. */
async function renderHud(farm: FarmState, locale: Locale = 'pl') {
  server = createMarketServer(farm);
  server.clockSkew = CLOCK_SKEW;
  vi.stubGlobal('fetch', vi.fn(server.fetch));
  const store = createFarmStore();
  await store.getState().load();
  cleanups.push(store.getState().start());
  render(
    <NextIntlClientProvider
      locale={locale}
      messages={messages[locale]}
      timeZone="UTC"
      onError={(error) => {
        throw error;
      }}
    >
      <FarmStoreContext value={store}>
        <Hud />
      </FarmStoreContext>
    </NextIntlClientProvider>,
  );
  return store;
}

const STOCK = farmWith({ grain: 12, potato: 1, tomato: 12 });

async function openMarket(farm: FarmState = STOCK, locale: Locale = 'pl') {
  const store = await renderHud(farm, locale);
  clickOpen(locale);
  await pass(LATENCY);
  return store;
}

/** Wiersz uprawy o danym numerze z tabeli w specce. */
function row(index: number, locale: Locale = 'pl'): HTMLElement {
  const crop = TEXTS[locale].crops[index] ?? '';
  const rows = within(dialog(locale))
    .getAllByRole('listitem')
    .filter(({ textContent }) => textContent?.includes(crop));
  expect(rows).toHaveLength(1);
  return rows[0] as HTMLElement;
}

const rowText = (index: number, locale: Locale = 'pl') => row(index, locale).textContent ?? '';
const priceOf = (index: number, locale: Locale = 'pl') =>
  rowText(index, locale).match(TEXTS[locale].price)?.[1];
const slider = (index: number, locale: Locale = 'pl') =>
  within(row(index, locale)).getByRole<HTMLInputElement>('slider');
const sellButton = (index: number, locale: Locale = 'pl') =>
  within(row(index, locale)).getByRole<HTMLButtonElement>('button', { name: TEXTS[locale].sell });
/** Kwota na przycisku „Sprzedaj za N”: ostatnia liczba, bo nazwa może też podawać ilość. */
const totalOf = (index: number) => Number(sellButton(index).textContent?.match(/\d+/g)?.at(-1));
const setAmount = (index: number, amount: number) =>
  fireEvent.change(slider(index), { target: { value: String(amount) } });

/** Czy w wierszu da się cokolwiek zrobić; wszystkie kontrolki muszą się zgadzać. */
function isActive(index: number): boolean {
  const controls = [
    slider(index),
    ...within(row(index)).getAllByRole<HTMLButtonElement>('button', { name: pl.sell }),
  ];
  const states = new Set(controls.map(({ disabled }) => !disabled));
  expect(states.size).toBe(1);
  return states.has(true);
}

/** Tekst ogłaszany przez czytnik. */
const resultText = (locale: Locale = 'pl') =>
  within(dialog(locale))
    .queryAllByRole('status')
    .map(({ textContent }) => textContent)
    .join(' ');

const coins = () =>
  screen.getByText('Monety').closest('.ui-counter')?.querySelector('.sr-only')?.textContent;

const pressEscape = () =>
  fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

function setVisibility(state: DocumentVisibilityState) {
  visibility = state;
  act(() => {
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0 + CLOCK_SKEW);
  cleanups = [];
  visibility = 'visible';
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => visibility === 'hidden');
  mockAbortTimeout();
});

afterEach(() => {
  cleanup();
  for (const stop of cleanups) stop();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('oferta', () => {
  // Ceny bazowe z tabeli w specce, bo mnożnik wynosi 1.
  it.each(['pl', 'en'] as const)('%s: zapas, cena, strzałka i pusty zapas', async (locale) => {
    const texts = TEXTS[locale];
    await renderHud(farmWith({ grain: 12, potato: 1, tomato: 3 }), locale);
    server.trends = { grain: 1, potato: -1, carrot: 0, tomato: 1 };
    clickOpen(locale);
    await pass(LATENCY);

    expect(within(dialog(locale)).getAllByRole('listitem')).toHaveLength(4);
    const expected = [
      { price: '20', owned: 12, trend: 'up' },
      { price: '28', owned: 1, trend: 'down' },
      { price: '36', owned: 0, trend: 'same' },
      { price: '45', owned: 3, trend: 'up' },
    ] as const;
    for (const [index, { price, owned, trend }] of expected.entries()) {
      expect(priceOf(index, locale)).toBe(price);
      expect(rowText(index, locale)).toContain(texts.owned(owned));
      const pictures = within(row(index, locale))
        .queryAllByRole('img')
        .map((picture) => picture.getAttribute('aria-label'));
      const described = [rowText(index, locale), ...pictures].join(' ');
      const shown = Object.values(texts.trends).filter((label) => described.includes(label));
      expect(shown).toEqual([texts.trends[trend]]);

      const controls = [
        ...within(row(index, locale)).queryAllByRole('slider'),
        ...within(row(index, locale)).queryAllByRole('button'),
      ];
      if (owned > 0) {
        expect(rowText(index, locale)).not.toContain(texts.nothing);
        expect(slider(index, locale).max).toBe(String(owned));
        expect(sellButton(index, locale).textContent).toContain(price);
      } else {
        expect(rowText(index, locale)).toContain(texts.nothing);
        expect(controls).toEqual([]);
      }
    }
  });

  it('odlicza do zmiany cen, ale czytnik nie czyta każdej sekundy', async () => {
    await openMarket();
    const countdown = () => dialog().textContent?.match(/\d+:\d\d/g);
    expect(countdown()).toEqual(['60:00']);
    await pass(90 * SECOND);
    // Zegar gry spóźnia się o drogę odpowiedzi, a czas zaokrągla się w górę.
    expect(countdown()).toEqual([expect.stringMatching(/^58:3[01]$/)]);
    for (const live of dialog().querySelectorAll('[role="status"], [role="alert"], [aria-live]')) {
      if (live.getAttribute('aria-live') !== 'off') expect(live.textContent).not.toMatch(/\d:\d\d/);
    }
  });

  it.each(['pl', 'en'] as const)('%s: nie podpowiada, czy czekać', async (locale) => {
    await openMarket(STOCK, locale);
    const advice =
      /czeka|warto|opłac|lepiej|lepsz|najlep|polec|radzi|wzrośnie|spadnie|wait|worth|better|best|recommend|should|advice|\btip\b|\bhint|will (rise|fall|drop)/i;
    expect(dialog(locale).textContent).not.toMatch(advice);
    expect(JSON.stringify(messages[locale].market)).not.toMatch(advice);
  });
});

describe('kwota za wybraną liczbę sztuk', () => {
  // Zboże: 20, 19, 18, 17, 16, 15 i dalej po 15 (cena minimalna).
  // Pomidory: 45, 43, 41, 38, 36, 34, 32, 29, 27, 25 i dalej po 23 (najwyżej −0,5).
  it.each([
    ['zboże', GRAIN, 1, 20],
    ['zboże', GRAIN, 5, 90],
    ['zboże', GRAIN, 12, 195],
    ['pomidory', TOMATO, 1, 45],
    ['pomidory', TOMATO, 5, 203],
    ['pomidory', TOMATO, 12, 396],
  ])('%s (%i): %i szt. za %i monet', async (_name, index, amount, total) => {
    await openMarket();
    expect(slider(index).value).toBe('1');
    if (amount > 1) setAmount(index, amount);
    expect(slider(index).value).toBe(String(amount));
    expect(totalOf(index)).toBe(total);
  });

  // Po 3 sprzedanych sztukach zboże: 17, 16, 15 i dalej po 15.
  it.each([
    [1, 17],
    [5, 78],
    [12, 183],
  ])('po wcześniejszej sprzedaży 3 zbóż: %i szt. za %i monet', async (amount, total) => {
    await openMarket(farmWith({ grain: 12 }, { saturated: { grain: 3 } }));
    expect(priceOf(GRAIN)).toBe('17');
    if (amount > 1) setAmount(GRAIN, amount);
    expect(totalOf(GRAIN)).toBe(total);
  });

  it('cena i kwota rosną same, gdy znika wpływ sprzedanych sztuk', async () => {
    await openMarket(farmWith({ grain: 12 }, { saturated: { grain: 3 } }));
    setAmount(GRAIN, 5);
    await pass(10 * MINUTE + SECOND);
    // 18 + 17 + 16 + 15 + 15
    expect([priceOf(GRAIN), totalOf(GRAIN)]).toEqual(['18', 81]);
    expect(server.quotes).toHaveLength(1);
  });

  it('mnożnik zmienia kwotę', async () => {
    await renderHud(STOCK);
    server.factors = DEARER;
    clickOpen();
    await pass(LATENCY);
    setAmount(GRAIN, 5);
    expect([priceOf(GRAIN), totalOf(GRAIN)]).toEqual(['24', 110]);
  });
});

describe('liczba sztuk', () => {
  it('jedna sztuka: suwak od 1 do 1', async () => {
    await openMarket();
    expect([slider(POTATO).min, slider(POTATO).max, slider(POTATO).value]).toEqual(['1', '1', '1']);
    expect(totalOf(POTATO)).toBe(28);
  });

  it('każda uprawa ma własną liczbę', async () => {
    await openMarket();
    setAmount(GRAIN, 5);
    setAmount(TOMATO, 2);
    expect(ALL.filter((index) => index !== CARROT).map((index) => slider(index).value)).toEqual([
      '5',
      '1',
      '2',
    ]);
  });

  it('spada razem z zapasem, a wysyłana jest ta, którą widać', async () => {
    const store = await openMarket();
    setAmount(GRAIN, 12);
    server.state = farmWith({ grain: 3 });
    act(() => store.getState().applySnapshot(server.snapshot()));
    expect([slider(GRAIN).max, slider(GRAIN).value]).toEqual(['3', '3']);
    // 20 + 19 + 18
    expect(totalOf(GRAIN)).toBe(57);
    fireEvent.click(sellButton(GRAIN));
    expect(server.posts.map(({ request }) => request.command)).toEqual([
      { type: 'sell', cropId: 'grain', amount: 3 },
    ]);
  });

  it('gdy zapas znika, znikają też kontrolki', async () => {
    const store = await openMarket();
    setAmount(GRAIN, 12);
    server.state = farmWith({});
    act(() => store.getState().applySnapshot(server.snapshot()));
    expect(rowText(GRAIN)).toContain(pl.nothing);
    expect(within(row(GRAIN)).queryByRole('slider')).toBeNull();
  });
});

describe('sprzedaż', () => {
  it.each(['pl', 'en'] as const)('%s: wynik przy niezmienionej cenie', async (locale) => {
    await openMarket(STOCK, locale);
    // Czytnik ogłasza zmiany tylko w elemencie, który już był na stronie.
    const status = within(dialog(locale)).getByRole('status');
    expect(status.textContent).toBe('');
    fireEvent.change(slider(GRAIN, locale), { target: { value: '5' } });
    fireEvent.click(sellButton(GRAIN, locale));
    await pass(LATENCY);
    expect(status.isConnected).toBe(true);
    expect(status.textContent).toBe(TEXTS[locale].sold);
    expect(rowText(GRAIN, locale)).toContain(TEXTS[locale].owned(7));
  });

  it.each(['pl', 'en'] as const)('%s: cena zmieniła się przed sprzedażą', async (locale) => {
    await openMarket(STOCK, locale);
    server.factors = DEARER;
    fireEvent.change(slider(GRAIN, locale), { target: { value: '5' } });
    fireEvent.click(sellButton(GRAIN, locale));
    await pass(LATENCY);
    expect(resultText(locale)).toContain(TEXTS[locale].changed);
    expect(resultText(locale)).not.toContain(TEXTS[locale].sold);
    expect(priceOf(GRAIN, locale)).toBe('19');
  });

  it('monety i zapas czekają na serwer, a kontrolki są wtedy nieaktywne', async () => {
    await openMarket();
    setAmount(GRAIN, 5);
    fireEvent.click(sellButton(GRAIN));
    expect(coins()).toBe('50');
    expect(rowText(GRAIN)).toContain(pl.owned(12));
    expect(slider(GRAIN).value).toBe('5');
    expect([GRAIN, POTATO, TOMATO].map(isActive)).toEqual([false, false, false]);
    expect(resultText()).toBe('');

    await pass(LATENCY);
    expect(coins()).toBe('140');
    expect(rowText(GRAIN)).toContain(pl.owned(7));
    expect(slider(GRAIN).value).toBe('1');
    expect([GRAIN, POTATO, TOMATO].map(isActive)).toEqual([true, true, true]);
    expect(server.posts).toHaveLength(1);
  });

  it('sprzedaż jednej uprawy nie zmienia liczby wybranej przy innej', async () => {
    await openMarket();
    setAmount(TOMATO, 4);
    setAmount(GRAIN, 5);
    fireEvent.click(sellButton(GRAIN));
    await pass(LATENCY);
    expect([slider(GRAIN).value, slider(TOMATO).value]).toEqual(['1', '4']);
  });

  it('można sprzedać wszystko: zostaje „Nic do sprzedania” i wynik', async () => {
    await openMarket();
    fireEvent.click(sellButton(POTATO));
    await pass(LATENCY);
    expect(rowText(POTATO)).toContain(pl.nothing);
    expect(resultText().match(/\d+/g)).toEqual(['1', '28']);
  });

  it('w czasie ponawiania kontrolki są nieaktywne, a potem jest wynik jednej sprzedaży', async () => {
    await openMarket();
    server.commandFaults = ['lost'];
    setAmount(GRAIN, 5);
    fireEvent.click(sellButton(GRAIN));
    await pass(LATENCY);
    expect([GRAIN, POTATO, TOMATO].map(isActive)).toEqual([false, false, false]);
    expect(coins()).toBe('50');
    await pass(SECOND + LATENCY);
    expect(resultText()).toBe(pl.sold);
    expect(coins()).toBe('140');
    expect([GRAIN, POTATO, TOMATO].map(isActive)).toEqual([true, true, true]);
  });

  it('ponawianie innej komendy też blokuje, a zwykłe wysyłanie zakupu nie', async () => {
    const store = await openMarket();
    server.commandFaults = [{ delay: SECOND }];
    act(() => {
      store.getState().submit({ type: 'buySeeds', cropId: 'grain' });
    });
    expect(isActive(GRAIN)).toBe(true);
    act(() => store.setState({ connection: 'retrying' }));
    expect(isActive(GRAIN)).toBe(false);
  });

  it('odmowa serwera: bez wyniku, z zapasem z serwera i znów aktywna', async () => {
    const store = await openMarket();
    server.state = farmWith({ grain: 3 });
    setAmount(GRAIN, 5);
    fireEvent.click(sellButton(GRAIN));
    await pass(LATENCY);
    expect(store.getState().notice).toBe('notEnoughProducts');
    expect(resultText()).toBe('');
    expect(rowText(GRAIN)).toContain(pl.owned(3));
    expect(Number(slider(GRAIN).value)).toBeLessThanOrEqual(3);
    expect(isActive(GRAIN)).toBe(true);
  });
});

describe('zamknięcie okna a wynik', () => {
  const sellAndClose = async (close: (store: FarmStoreApi) => void) => {
    const store = await openMarket();
    setAmount(GRAIN, 5);
    fireEvent.click(sellButton(GRAIN));
    await pass(LATENCY);
    expect(resultText()).toBe(pl.sold);
    act(() => close(store));
    expect(screen.queryByRole('dialog', { name: pl.open })).toBeNull();
    clickOpen();
    await pass(LATENCY);
  };

  it.each<[string, (store: FarmStoreApi) => void]>([
    ['Esc', () => pressEscape()],
    ['wybór pola', (store) => store.getState().selectTile({ x: 0, y: 0 })],
    ['otwarcie sklepu', () => fireEvent.click(screen.getByRole('button', { name: pl.shop }))],
  ])('%s czyści wynik', async (_way, close) => {
    await sellAndClose(close);
    expect(priceOf(GRAIN)).toBe('15');
    expect(resultText()).toBe('');
  });

  it('wynik, który przyszedł po zamknięciu, widać po ponownym otwarciu', async () => {
    await openMarket();
    setAmount(GRAIN, 5);
    fireEvent.click(sellButton(GRAIN));
    pressEscape();
    await pass(LATENCY);
    clickOpen();
    await pass(LATENCY);
    expect(resultText()).toBe(pl.sold);
  });
});

describe('pobieranie cen', () => {
  const gaps = (requests: readonly number[]) =>
    requests.slice(1).map((at, index) => at - (requests[index] ?? 0));

  it('zamknięte okno nie pyta o ceny, każde otwarcie pyta raz', async () => {
    startBeforeChange(3 * MINUTE);
    await renderHud(STOCK);
    await pass(MINUTE);
    expect(server.quotes).toEqual([]);
    clickOpen();
    await pass(MINUTE);
    expect(server.quotes).toHaveLength(1);
    pressEscape();
    // Zmiana cen przy zamkniętym oknie.
    await pass(2 * MINUTE);
    expect(server.quotes).toHaveLength(1);
    clickOpen();
    await pass(LATENCY);
    expect(server.quotes).toHaveLength(2);
    expect(isActive(GRAIN)).toBe(true);
  });

  it('o pełnej godzinie pobiera nowe ceny raz, wcześniej nie', async () => {
    startBeforeChange(30 * SECOND);
    await openMarket();
    await pass(25 * SECOND);
    expect(server.quotes).toHaveLength(1);
    expect(priceOf(GRAIN)).toBe('20');
    server.factors = DEARER;
    await pass(8 * SECOND);
    expect(server.quotes).toHaveLength(2);
    expect(priceOf(GRAIN)).toBe('24');
    expect(isActive(GRAIN)).toBe(true);
    await pass(MINUTE);
    expect(server.quotes).toHaveLength(2);
  });

  it('nieaktualnej ceny nie pokazuje i nie pozwala po niej sprzedać', async () => {
    startBeforeChange(10 * SECOND);
    await openMarket();
    server.quoteFaults = Array.from({ length: 4 }, () => 'down' as const);
    server.factors = DEARER;
    await pass(12 * SECOND);
    expect(ALL.map((index) => priceOf(index))).toEqual(['…', '…', '…', '…']);
    expect([GRAIN, POTATO, TOMATO].map(isActive)).toEqual([false, false, false]);
    expect(sellButton(GRAIN).textContent).not.toMatch(/\d/);
    fireEvent.click(sellButton(GRAIN));
    expect(server.posts).toEqual([]);
    // Zapas jest nadal znany.
    expect(rowText(GRAIN)).toContain(pl.owned(12));

    await pass(20 * SECOND);
    expect(priceOf(GRAIN)).toBe('24');
    expect(isActive(GRAIN)).toBe(true);
  });

  it('po błędzie pyta znowu po 1, 2, 4 i dalej co 8 s, aż do skutku', async () => {
    await renderHud(STOCK);
    server.quoteFaults = Array.from({ length: 6 }, () => 'down' as const);
    clickOpen();
    await pass(MINUTE);
    expect(gaps(server.quotes)).toEqual([1, 2, 4, 8, 8, 8].map((seconds) => seconds * SECOND));
    expect(priceOf(GRAIN)).toBe('20');
  });

  it('ceny już nieważne przy odbiorze: te same przerwy, a nie pytanie w kółko', async () => {
    await renderHud(STOCK);
    server.quotesExpired = true;
    clickOpen();
    await pass(16 * SECOND);
    expect(gaps(server.quotes)).toEqual([1, 2, 4, 8].map((seconds) => seconds * SECOND + LATENCY));
    server.quotesExpired = false;
    await pass(9 * SECOND);
    expect(priceOf(GRAIN)).toBe('20');
  });

  it('zamknięcie okna przerywa ponawianie', async () => {
    await renderHud(STOCK);
    server.quoteFaults = ['down', 'down'];
    clickOpen();
    await pass(SECOND);
    expect(server.quotes).toHaveLength(2);
    pressEscape();
    await pass(MINUTE);
    expect(server.quotes).toHaveLength(2);
  });

  it.each(['pl', 'en'] as const)(
    '%s: bez cen czeka, a po błędzie można ponowić',
    async (locale) => {
      const { retry } = TEXTS[locale];
      await renderHud(STOCK, locale);
      server.quoteFaults = [{ status: 500 }, { delay: 500 }];
      clickOpen(locale);
      const retryButton = () => within(dialog(locale)).queryByRole('button', { name: retry });
      expect(dialog(locale).textContent).not.toMatch(TEXTS[locale].price);
      expect(retryButton()).toBeNull();
      await pass(LATENCY);

      const button = retryButton();
      if (!button) throw new Error('Brak przycisku ponowienia');
      fireEvent.click(button);
      await pass(0);
      expect(server.quotes).toHaveLength(2);
      // Próba trwa: ani drugi klik, ani zaplanowane ponowienie nie wysyłają kolejnej.
      fireEvent.click(retryButton() ?? button);
      await pass(500);
      expect(server.maxPendingQuotes).toBe(1);
      expect(priceOf(GRAIN, locale)).toBe('20');
      expect(retryButton()).toBeNull();
      await pass(MINUTE);
      expect(server.quotes).toHaveLength(2);
    },
  );

  it('po powrocie do karty od razu chowa starą cenę i pobiera nową', async () => {
    await openMarket();
    setVisibility('hidden');
    // Uśpiona karta: czas płynie, a zegary stoją.
    vi.setSystemTime(Date.now() + 70 * MINUTE);
    server.factors = DEARER;
    expect(server.quotes).toHaveLength(1);
    setVisibility('visible');
    expect(priceOf(GRAIN)).toBe('…');
    expect(isActive(GRAIN)).toBe(false);
    await pass(LATENCY);
    expect(server.quotes).toHaveLength(2);
    expect(priceOf(GRAIN)).toBe('24');
  });

  it('po powrocie do karty sprawdza ceny także w tej samej godzinie', async () => {
    await openMarket();
    setVisibility('hidden');
    await pass(5 * SECOND);
    expect(server.quotes).toHaveLength(1);
    setVisibility('visible');
    expect(priceOf(GRAIN)).toBe('20');
    await pass(LATENCY);
    expect(server.quotes).toHaveLength(2);
  });

  it('powrót do karty w czasie żądania nie wysyła drugiego', async () => {
    await renderHud(STOCK);
    server.quoteFaults = [{ delay: SECOND }];
    clickOpen();
    setVisibility('hidden');
    setVisibility('visible');
    await pass(500);
    expect(server.quotes).toHaveLength(1);
    await pass(MINUTE);
    expect(server.maxPendingQuotes).toBe(1);
    expect(priceOf(GRAIN)).toBe('20');
  });

  it('powrót do karty przy zamkniętym oknie o nic nie pyta', async () => {
    await openMarket();
    pressEscape();
    setVisibility('hidden');
    setVisibility('visible');
    await pass(MINUTE);
    expect(server.quotes).toHaveLength(1);
  });
});

describe('okno i fokus', () => {
  it('przycisk otwiera je i zamyka sklep; okno dostaje fokus i nie jest modalne', async () => {
    const store = await renderHud(STOCK);
    fireEvent.click(screen.getByRole('button', { name: pl.shop }));
    clickOpen();
    expect(screen.getAllByRole('dialog')).toEqual([dialog()]);
    expect(store.getState().openWindow).toBe('market');
    expect(dialog().getAttribute('aria-modal')).not.toBe('true');
    expect(document.activeElement).toBe(dialog());
    expect(openButton().getAttribute('aria-expanded')).toBe('true');
  });

  it.each<[string, () => void]>([
    ['Esc', () => pressEscape()],
    [
      'przycisk zamknięcia',
      () => fireEvent.click(within(dialog()).getByRole('button', { name: pl.close })),
    ],
  ])('%s zamyka i oddaje fokus przyciskowi rynku', async (_way, closeIt) => {
    await openMarket();
    closeIt();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(openButton());
  });

  it('„Sprzedaj” oddaje fokus oknu na czas sprzedaży i potem go odzyskuje', async () => {
    await openMarket();
    sellButton(GRAIN).focus();
    fireEvent.click(sellButton(GRAIN));
    expect(document.activeElement).toBe(dialog());
    await pass(LATENCY);
    expect(document.activeElement).toBe(sellButton(GRAIN));
  });

  it('nie zabiera fokusu, który gracz w tym czasie przeniósł', async () => {
    await openMarket();
    sellButton(GRAIN).focus();
    fireEvent.click(sellButton(GRAIN));
    const close = within(dialog()).getByRole('button', { name: pl.close });
    close.focus();
    await pass(LATENCY);
    expect(document.activeElement).toBe(close);
  });

  it('po sprzedaniu wszystkiego fokus zostaje w oknie', async () => {
    await openMarket();
    sellButton(POTATO).focus();
    fireEvent.click(sellButton(POTATO));
    await pass(LATENCY);
    expect(rowText(POTATO)).toContain(pl.nothing);
    expect(document.activeElement).toBe(dialog());
  });
});
