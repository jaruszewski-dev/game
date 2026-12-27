// @vitest-environment jsdom
import { createFarmState, type FarmState, type QueuedAction } from '@osada/game-core';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { messages } from '../../messages';
import { createFarmStore, FarmStoreContext } from '../farm-store';
import { Hud } from './hud';

const T0 = 1_800_000_000_000;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const GRASS = { x: 0, y: 0 };

const CLEAR_GRASS: QueuedAction = {
  id: 1,
  energyCost: 1,
  durationMs: 2 * MINUTE,
  command: { type: 'clear', ...GRASS },
};

const farmWith = (
  changes: Partial<FarmState> = {},
  actions: readonly QueuedAction[] = [],
): FarmState => ({
  ...createFarmState(T0),
  nextObjectId: 2,
  objects: [{ id: 1, type: 'obstacle', obstacleId: 'tallGrass', ...GRASS }],
  queue: { startedAt: T0, nextActionId: 2, actions: [...actions] },
  ...changes,
});

const withSeeds = (seeds: FarmState['inventory']['seeds']): Partial<FarmState> => ({
  inventory: { seeds, products: { grain: 0, potato: 0, carrot: 0, tomato: 0 } },
});

const TEXTS = {
  pl: {
    open: 'Sklep',
    title: 'Sklep z nasionami',
    buy: 'Kup',
    close: 'Zamknij',
    owned: (count: number) => `Masz: ${count}`,
    fromLevel: (level: number) => `Od poziomu ${level}`,
    coins: 'Monety',
    crops: ['Zboże', 'Ziemniaki', 'Marchew', 'Pomidory'],
    full: 'Brak miejsca w ekwipunku. Sprzedaj plony albo zasiej nasiona.',
    someFull: 'Na część nasion nie ma miejsca w ekwipunku. Sprzedaj plony albo zasiej nasiona.',
  },
  en: {
    open: 'Shop',
    title: 'Seed shop',
    buy: 'Buy',
    close: 'Close',
    owned: (count: number) => `You have: ${count}`,
    fromLevel: (level: number) => `From level ${level}`,
    coins: 'Coins',
    crops: ['Grain', 'Potatoes', 'Carrots', 'Tomatoes'],
    full: 'Your inventory is full. Sell crops or sow seeds.',
    someFull: 'There is no room for some seeds. Sell crops or sow seeds.',
  },
};
type Locale = keyof typeof TEXTS;
const pl = TEXTS.pl;
const [GRAIN, POTATO, CARROT, TOMATO] = [0, 1, 2, 3];

/** Prawdziwy magazyn bez `start()`: komendy zostają w `outbox`, nic nie idzie do sieci. */
function renderHud(farm: FarmState, locale: Locale = 'pl') {
  const store = createFarmStore();
  store.getState().applySnapshot({ farmId: 'farm', state: farm, revision: 1, serverTime: T0 });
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

const shopButton = (locale: Locale = 'pl') =>
  screen.getByRole('button', { name: TEXTS[locale].open });
const dialog = (locale: Locale = 'pl') => screen.getByRole('dialog', { name: TEXTS[locale].title });

function openShop(farm: FarmState = farmWith(), locale: Locale = 'pl') {
  const store = renderHud(farm, locale);
  // Klik myszą w przeglądarce ustawia fokus na przycisku; `fireEvent` nie.
  shopButton(locale).focus();
  fireEvent.click(shopButton(locale));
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
const buyButton = (index: number, locale: Locale = 'pl') =>
  within(row(index, locale)).getByRole<HTMLButtonElement>('button', {
    name: new RegExp(`^${TEXTS[locale].buy}`),
  });
const canBuy = () =>
  [GRAIN, POTATO, CARROT, TOMATO].map((index) =>
    within(row(index))
      .queryAllByRole<HTMLButtonElement>('button')
      .some(({ disabled }) => !disabled),
  );

const coins = () =>
  screen.getByText(pl.coins).closest('.ui-counter')?.querySelector('.sr-only')?.textContent;
const sentCommands = (store: ReturnType<typeof createFarmStore>) =>
  store.getState().outbox.map(({ command }) => command);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('oferta', () => {
  // Ceny i poziomy z tabeli w docs/specs/04-ekonomia.md.
  it.each(['pl', 'en'] as const)('%s: ceny, posiadane nasiona i blokady', (locale) => {
    const texts = TEXTS[locale];
    openShop(farmWith(withSeeds({ grain: 2, potato: 0, carrot: 11, tomato: 4 })), locale);
    expect(within(dialog(locale)).getAllByRole('listitem')).toHaveLength(4);
    const expected = [
      { price: '15', owned: 2, level: null },
      { price: '20', owned: 0, level: 2 },
      { price: '25', owned: 11, level: 3 },
      { price: '30', owned: 4, level: 4 },
    ];
    for (const [index, { price, owned, level }] of expected.entries()) {
      const text = rowText(index, locale);
      expect(text.match(/\d+/g)).toContain(price);
      expect(text).toContain(texts.owned(owned));
      if (level) expect(text).toContain(texts.fromLevel(level));
      else expect(text).not.toContain(texts.fromLevel(1));
    }
    expect(buyButton(GRAIN, locale).disabled).toBe(false);
    expect(
      within(dialog(locale)).getByRole('button', { name: new RegExp(`^${texts.close}`) }),
    ).toBeDefined();
  });

  it.each([
    [1, 0, [true, false, false, false]],
    [2, 30, [true, true, false, false]],
    [3, 80, [true, true, true, false]],
    [4, 150, [true, true, true, true]],
  ])('poziom %i: kupić można tylko odblokowane uprawy', (level, xp, expected) => {
    openShop(farmWith({ xp, coins: 1000 }));
    expect(canBuy()).toEqual(expected);
    const locked = [GRAIN, POTATO, CARROT, TOMATO].map((index) =>
      rowText(index).includes('Od poziomu'),
    );
    expect(locked).toEqual([false, level < 2, level < 3, level < 4]);
  });

  it('bez monet „Kup” jest nieaktywne, ale to nie blokada poziomu', () => {
    openShop(farmWith({ xp: 150, coins: 24 }));
    expect(canBuy()).toEqual([true, true, false, false]);
    expect(buyButton(CARROT).disabled).toBe(true);
    expect(rowText(CARROT)).not.toContain('Od poziomu');
  });

  it('awans przy otwartym oknie odblokowuje uprawę', () => {
    const store = openShop(farmWith({ xp: 29 }, [CLEAR_GRASS]));
    expect(canBuy()).toEqual([true, false, false, false]);
    act(() => {
      vi.advanceTimersByTime(2 * MINUTE);
      store.getState().tick();
    });
    expect(canBuy()).toEqual([true, true, false, false]);
    expect(rowText(POTATO)).not.toContain('Od poziomu');
  });
});

describe('zakup', () => {
  it('jedno kliknięcie to jedna komenda: 50 monet spada do 35, przybywa nasiono', () => {
    const store = openShop();
    fireEvent.click(buyButton(GRAIN));
    expect(sentCommands(store)).toEqual([{ type: 'buySeeds', cropId: 'grain' }]);
    expect(coins()).toBe('35');
    expect(rowText(GRAIN)).toContain(pl.owned(1));
    expect(dialog()).toBeDefined();
  });

  it('kupuje uprawę z klikniętego wiersza', () => {
    const store = openShop(farmWith({ xp: 150, coins: 200 }));
    for (const index of [TOMATO, POTATO, CARROT]) fireEvent.click(buyButton(index));
    expect(sentCommands(store)).toEqual([
      { type: 'buySeeds', cropId: 'tomato' },
      { type: 'buySeeds', cropId: 'potato' },
      { type: 'buySeeds', cropId: 'carrot' },
    ]);
    expect(coins()).toBe('125');
  });

  it('szybkie kliknięcia: za 50 monet najwyżej trzy zboża, bez komunikatu o błędzie', () => {
    const store = openShop();
    for (let click = 0; click < 5; click += 1) fireEvent.click(buyButton(GRAIN));
    expect(sentCommands(store)).toHaveLength(3);
    expect(coins()).toBe('5');
    expect(rowText(GRAIN)).toContain(pl.owned(3));
    expect(buyButton(GRAIN).disabled).toBe(true);
    expect(store.getState().notice).toBeNull();
  });

  it('działa przy pełnej kolejce', () => {
    const store = openShop(farmWith({ queueLimit: 1 }, [CLEAR_GRASS]));
    fireEvent.click(buyButton(GRAIN));
    expect(sentCommands(store)).toEqual([{ type: 'buySeeds', cropId: 'grain' }]);
  });

  it('w czasie ponawiania jest nieaktywny', () => {
    const store = openShop(farmWith({ xp: 150, coins: 200 }));
    act(() => store.setState({ connection: 'retrying' }));
    expect(canBuy()).toEqual([false, false, false, false]);
    act(() => store.setState({ connection: 'ok' }));
    expect(canBuy()).toEqual([true, true, true, true]);
  });

  it('ogłasza w oknie, ile nasion ma teraz gracz', () => {
    openShop(farmWith(withSeeds({ grain: 6, potato: 0, carrot: 0, tomato: 0 })));
    // Czytnik ogłasza zmiany tylko w elemencie, który już był na stronie.
    const status = within(dialog()).getByRole('status');
    expect(status.textContent).not.toMatch(/\d/);
    for (const owned of ['7', '8']) {
      fireEvent.click(buyButton(GRAIN));
      expect(within(dialog()).getByRole('status')).toBe(status);
      expect(status.textContent?.toLowerCase()).toContain('zboże');
      expect(status.textContent?.match(/\d+/g)).toEqual([owned]);
    }
  });
});

describe('brak miejsca w ekwipunku', () => {
  const rich = (seeds: FarmState['inventory']['seeds']) =>
    farmWith({ xp: 150, coins: 1000, ...withSeeds(seeds) });

  it.each(['pl', 'en'] as const)('%s: okno raz i widocznie mówi, co zrobić', (locale) => {
    openShop(rich({ grain: 60, potato: 30, carrot: 30, tomato: 30 }), locale);
    for (const index of [GRAIN, POTATO, CARROT, TOMATO]) {
      expect(buyButton(index, locale).disabled).toBe(true);
    }
    const texts = within(dialog(locale)).getAllByText(TEXTS[locale].full);
    expect(texts).toHaveLength(1);
    expect(texts[0]?.closest('.sr-only')).toBeNull();
  });

  it('uprawa z niepełnym stosem jest nadal do kupienia, a powód dotyczy reszty', () => {
    openShop(rich({ grain: 119, potato: 30, carrot: 0, tomato: 0 }));
    expect(canBuy()).toEqual([true, false, false, false]);
    expect(within(dialog()).getByText(pl.someFull)).toBeDefined();
  });

  it.each(['pl', 'en'] as const)(
    '%s: część nasion się mieści, więc tekst mówi o reszcie',
    (locale) => {
      openShop(rich({ grain: 119, potato: 30, carrot: 0, tomato: 0 }), locale);
      const texts = within(dialog(locale)).getAllByText(TEXTS[locale].someFull);
      expect(texts).toHaveLength(1);
      expect(texts[0]?.closest('[aria-live="polite"]')).not.toBeNull();
      expect(texts[0]?.closest('.sr-only')).toBeNull();
      expect(within(dialog(locale)).queryByText(TEXTS[locale].full)).toBeNull();
    },
  );

  it('nic nie da się kupić, choć reszcie brakuje monet i poziomu: ekwipunek jest pełny', () => {
    // 2. poziom i 15 monet: zboże się nie mieści, na ziemniaki brak monet, reszta zablokowana.
    openShop(
      farmWith({
        xp: 30,
        coins: 15,
        ...withSeeds({ grain: 150, potato: 0, carrot: 0, tomato: 0 }),
      }),
    );
    expect(canBuy()).toEqual([false, false, false, false]);
    expect(within(dialog()).getAllByText(pl.full)).toHaveLength(1);
    expect(within(dialog()).queryByText(pl.someFull)).toBeNull();
  });

  it('szybkie kliknięcia kupują tylko tyle, ile się mieści, bez komunikatu o błędzie', () => {
    const store = openShop(rich({ grain: 149, potato: 0, carrot: 0, tomato: 0 }));
    // Uprawy bez stosu już się nie mieszczą, więc powód widać od razu.
    expect(canBuy()).toEqual([true, false, false, false]);
    for (let click = 0; click < 3; click += 1) fireEvent.click(buyButton(GRAIN));
    expect(sentCommands(store)).toHaveLength(1);
    expect(coins()).toBe('985');
    expect(rowText(GRAIN)).toContain(pl.owned(150));
    expect(canBuy()).toEqual([false, false, false, false]);
    expect(within(dialog()).getAllByText(pl.full)).toHaveLength(1);
    expect(store.getState().notice).toBeNull();
  });

  it('powód pojawia się w elemencie, który był już w oknie, i znika po zwolnieniu miejsca', () => {
    const store = openShop(farmWith(withSeeds({ grain: 30, potato: 30, carrot: 30, tomato: 30 })));
    const setSeeds = (grain: number) =>
      act(() => {
        const seeds = { grain, potato: 30, carrot: 30, tomato: 30 };
        store.getState().applySnapshot({
          farmId: 'farm',
          state: farmWith(withSeeds(seeds)),
          revision: 2,
          serverTime: T0,
        });
      });
    const live = [...dialog().querySelectorAll('[aria-live="polite"]')];
    expect(within(dialog()).queryByText(pl.full)).toBeNull();
    setSeeds(60);
    expect(live).toContain(within(dialog()).getByText(pl.full).closest('[aria-live="polite"]'));
    setSeeds(59);
    expect(within(dialog()).queryByText(pl.full)).toBeNull();
  });

  it('bez monet i na za niskim poziomie okno nie mówi o ekwipunku', () => {
    openShop(
      farmWith({ coins: 14, ...withSeeds({ grain: 150, potato: 0, carrot: 0, tomato: 0 }) }),
    );
    expect(canBuy()).toEqual([false, false, false, false]);
    expect(within(dialog()).queryByText(pl.full)).toBeNull();
  });
});

describe('okno i fokus', () => {
  const pressEscape = () =>
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });

  it('otwiera je przycisk; ma wspólny wygląd, nie jest modalne i dostaje fokus', () => {
    renderHud(farmWith());
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(shopButton());
    expect(dialog().classList.contains('ui-window')).toBe(true);
    expect(dialog().getAttribute('aria-modal')).not.toBe('true');
    expect(document.activeElement).toBe(dialog());
  });

  it.each([
    ['klawisz Esc', pressEscape],
    [
      'przycisk zamknięcia',
      () => fireEvent.click(within(dialog()).getByRole('button', { name: /^Zamknij/ })),
    ],
  ])('%s zamyka i oddaje fokus przyciskowi sklepu', (_way, closeIt) => {
    const store = openShop();
    closeIt();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(store.getState().openWindow).toBeNull();
    expect(document.activeElement).toBe(shopButton());
  });

  it('Esc działa też po utracie fokusu, a inne klawisze nie zamykają', () => {
    openShop();
    (document.activeElement as HTMLElement).blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: 'a' });
    expect(dialog()).toBeDefined();
    pressEscape();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('wybór pola zamyka okno, ale nie przenosi fokusu na przycisk sklepu', () => {
    const store = openShop();
    act(() => store.getState().selectTile(GRASS));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).not.toBe(shopButton());
    // Zamknięte okno nie słucha już klawiszy: Esc należy do menu pola.
    pressEscape();
    expect(store.getState().selectedTile).toEqual(GRASS);
    expect(document.activeElement).not.toBe(shopButton());
  });

  it('fokus zostaje na „Kup”, dopóki stać na następne, potem przechodzi na okno', () => {
    const store = openShop(farmWith({ coins: 30 }));
    buyButton(GRAIN).focus();
    fireEvent.click(buyButton(GRAIN));
    act(() => {
      vi.advanceTimersByTime(SECOND);
      store.getState().tick();
    });
    expect(document.activeElement).toBe(buyButton(GRAIN));
    fireEvent.click(buyButton(GRAIN));
    expect(document.activeElement).toBe(dialog());
  });

  it('zniknięcie farmy przy otwartym oknie nie psuje HUD', () => {
    const store = openShop();
    act(() => store.setState({ farm: null, base: null }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
