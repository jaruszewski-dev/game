// @vitest-environment jsdom
import { createFarmState, type FarmState, type QueuedAction } from '@osada/game-core';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { messages } from '../../messages';
import { createFarmStore, FarmStoreContext } from '../farm-store';
import { Hud } from './hud';

/** Czas serwera; zegar gracza spieszy się o godzinę. */
const T0 = 1_800_000_000_000;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const CLOCK_SKEW = 60 * MINUTE;

const GRASS = { x: 0, y: 0 };
const BUSH = { x: 1, y: 0 };
const BED = { x: 2, y: 0 };
const RIPE = { x: 3, y: 0 };

// Id inne niż pozycje w kolejce, żeby pomyłka była widoczna.
const CLEAR_GRASS: QueuedAction = {
  id: 7,
  energyCost: 1,
  durationMs: 2 * MINUTE,
  command: { type: 'clear', ...GRASS },
};
const CLEAR_BUSH: QueuedAction = {
  id: 8,
  energyCost: 2,
  durationMs: 150 * SECOND,
  command: { type: 'clear', ...BUSH },
};
const SOW: QueuedAction = {
  id: 9,
  energyCost: 1,
  durationMs: 30 * SECOND,
  command: { type: 'sow', ...BED, cropId: 'potato' },
};
const HARVEST: QueuedAction = {
  id: 10,
  energyCost: 0,
  durationMs: 10 * SECOND,
  command: { type: 'harvest', ...RIPE },
};

const farmWith = (
  changes: Partial<FarmState> = {},
  actions: readonly QueuedAction[] = [],
): FarmState => ({
  ...createFarmState(T0),
  energy: { value: 13, regenFrom: T0 },
  nextObjectId: 5,
  objects: [
    { id: 1, type: 'obstacle', obstacleId: 'tallGrass', ...GRASS },
    { id: 2, type: 'obstacle', obstacleId: 'bush', ...BUSH },
    { id: 3, type: 'bed', ...BED, crop: null },
    { id: 4, type: 'bed', ...RIPE, crop: { cropId: 'carrot', grownAt: T0 - MINUTE } },
  ],
  queue: { startedAt: T0, nextActionId: 11, actions: [...actions] },
  ...changes,
});

const TEXTS = {
  pl: {
    energy: 'Energia',
    energyIn: (time: string) => `Energia · +1 za ${time}`,
    coins: 'Monety',
    level: (level: number) => `Poziom ${level}`,
    queue: 'Kolejka',
    startsIn: /początek za (\d+:\d\d)/i,
    emptySlot: 'Wolne miejsce',
    cancel: 'Anuluj',
    clear: 'Oczyszczanie',
    tallGrass: 'Wysoka trawa',
    bush: 'Krzaki',
    sow: 'Sianie',
    harvest: 'Zbiór',
    inventory: 'Ekwipunek',
    seeds: 'Nasiona',
    products: 'Plony',
    crops: ['Zboże', 'Ziemniaki', 'Marchew', 'Pomidory'],
  },
  en: {
    energy: 'Energy',
    energyIn: (time: string) => `Energy · +1 in ${time}`,
    coins: 'Coins',
    level: (level: number) => `Level ${level}`,
    queue: 'Queue',
    startsIn: /starts in (\d+:\d\d)/i,
    emptySlot: 'Empty slot',
    cancel: 'Cancel',
    clear: 'Clearing',
    tallGrass: 'Tall grass',
    bush: 'Bushes',
    sow: 'Sowing',
    harvest: 'Harvesting',
    inventory: 'Inventory',
    seeds: 'Seeds',
    products: 'Crops',
    crops: ['Grain', 'Potatoes', 'Carrots', 'Tomatoes'],
  },
};
const pl = TEXTS.pl;

/** Prawdziwy magazyn bez `start()`: komendy zostają w `outbox`, nic nie idzie do sieci. */
function renderHud(farm: FarmState, locale: 'pl' | 'en' = 'pl') {
  const store = createFarmStore();
  store.getState().applySnapshot({ farmId: 'farm', state: farm, revision: 1, serverTime: T0 });
  const { container } = render(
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
  return { store, container };
}

type Store = ReturnType<typeof createFarmStore>;

const tickAfter = (store: Store, ms: number) =>
  act(() => {
    vi.advanceTimersByTime(ms);
    store.getState().tick();
  });

const sentCommands = (store: Store) => store.getState().outbox.map(({ command }) => command);

/** Wartość licznika o dokładnie takiej etykiecie. */
const counterValue = (label: string) =>
  screen.getByText(label).closest('.ui-counter')?.querySelector('.sr-only')?.textContent;

const queuePanel = (name = pl.queue) => screen.getByRole('region', { name });
const slots = (name = pl.queue) => within(queuePanel(name)).getAllByRole('listitem');
const slotTexts = (name = pl.queue) => slots(name).map((slot) => slot.textContent ?? '');

function slot(index: number): HTMLElement {
  const found = slots()[index];
  if (!found) throw new Error(`Brak miejsca ${index} w kolejce`);
  return found;
}

const cancelIn = (index: number) => within(slot(index)).getByRole<HTMLButtonElement>('button');

function xpBar() {
  const bar = screen.getByRole('progressbar');
  const attribute = (name: string) => bar.getAttribute(`aria-${name}`) ?? '';
  return {
    bar,
    ratio: Number(attribute('valuenow')) / Number(attribute('valuemax')),
    text: attribute('valuetext'),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0 + CLOCK_SKEW);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('energia i monety', () => {
  it('pokazuje energię, czas do następnego punktu i monety', () => {
    const { store } = renderHud(farmWith({ coins: 35 }));
    expect(counterValue(pl.energyIn('3:00'))).toBe('13/20');
    expect(counterValue(pl.coins)).toBe('35');
    tickAfter(store, 19 * SECOND);
    expect(counterValue(pl.energyIn('2:41'))).toBe('13/20');
  });

  it('po odnowieniu punktu odlicza do kolejnego', () => {
    const { store } = renderHud(farmWith());
    tickAfter(store, 3 * MINUTE - SECOND);
    expect(counterValue(pl.energyIn('0:01'))).toBe('13/20');
    tickAfter(store, SECOND);
    expect(counterValue(pl.energyIn('3:00'))).toBe('14/20');
  });

  it('odliczanie znika, gdy energia się dopełni', () => {
    const { store } = renderHud(farmWith({ energy: { value: 19, regenFrom: T0 } }));
    expect(counterValue(pl.energyIn('3:00'))).toBe('19/20');
    tickAfter(store, 3 * MINUTE);
    expect(counterValue(pl.energy)).toBe('20/20');
    expect(screen.queryByText(/\+1/)).toBeNull();
  });
});

describe('poziom', () => {
  it.each([
    { xp: 0, level: 1, ratio: 0, next: '30' },
    { xp: 45, level: 2, ratio: 0.3, next: '80' },
    { xp: 115, level: 3, ratio: 0.5, next: '150' },
    { xp: 249, level: 4, ratio: 0.99, next: '250' },
  ])('$xp XP: poziom $level, pasek od progu do progu', ({ xp, level, ratio, next }) => {
    renderHud(farmWith({ xp }));
    const { bar, ratio: shown, text } = xpBar();
    expect(bar).toBe(screen.getByRole('progressbar', { name: new RegExp(pl.level(level)) }));
    expect(shown).toBeCloseTo(ratio);
    expect(text.match(/\d+/g)).toEqual([String(xp), next]);
  });

  it.each([250, 260])('%i XP: ostatni poziom ma pełny pasek i żadnego progu', (xp) => {
    renderHud(farmWith({ xp }));
    const { bar, ratio, text } = xpBar();
    expect(bar).toBe(screen.getByRole('progressbar', { name: new RegExp(pl.level(5)) }));
    expect(ratio).toBe(1);
    expect(text.match(/\d+/g)).toEqual([String(xp)]);
  });
});

describe('kolejka', () => {
  it('trwająca pokazuje czas do końca, czekająca czas do początku, reszta jest wolna', () => {
    const { store } = renderHud(farmWith({ queueLimit: 4 }, [CLEAR_GRASS, CLEAR_BUSH, SOW]));
    tickAfter(store, 30 * SECOND);
    const [running = '', second = '', third = '', free = ''] = slotTexts();

    expect(running).toContain('1:30');
    expect(running).not.toMatch(pl.startsIn);
    // Krzaki po trawie (2:00), sianie po krzakach (2:30); minęło 0:30.
    expect(second.match(pl.startsIn)?.[1]).toBe('1:30');
    expect(third.match(pl.startsIn)?.[1]).toBe('4:00');
    expect(free).toContain(pl.emptySlot);
    expect(free).not.toMatch(/\d:\d\d/);
    expect(within(slot(3)).queryByRole('button')).toBeNull();
  });

  it('nazwa mówi, czego dotyczy czynność', () => {
    renderHud(farmWith({ queueLimit: 4 }, [CLEAR_GRASS, CLEAR_BUSH, SOW, HARVEST]));
    const names = [
      [pl.clear, pl.tallGrass],
      [pl.clear, pl.bush],
      [pl.sow, 'Ziemniaki'],
      [pl.harvest, 'Marchew'],
    ];
    for (const [index, [action = '', object = '']] of names.entries()) {
      expect(slotTexts()[index]).toContain(action);
      expect(slotTexts()[index]).toContain(object);
      expect(cancelIn(index)).toBe(
        within(slot(index)).getByRole('button', { name: new RegExp(`^${pl.cancel}: ${action}`) }),
      );
    }
  });

  it.each([1, 3, 5])('ma tyle miejsc, ile queueLimit: %i', (queueLimit) => {
    renderHud(farmWith({ queueLimit }, [CLEAR_GRASS]));
    expect(slots()).toHaveLength(queueLimit);
    expect(slotTexts().filter((text) => text.includes(pl.emptySlot))).toHaveLength(queueLimit - 1);
  });

  it('po końcu trwającej następna zajmuje jej miejsce', () => {
    const { store } = renderHud(farmWith({}, [CLEAR_GRASS, CLEAR_BUSH]));
    tickAfter(store, 2 * MINUTE);
    const [running = '', ...rest] = slotTexts();
    expect(running).toContain(pl.bush);
    expect(running).toContain('2:30');
    expect(running).not.toMatch(pl.startsIn);
    expect(rest.every((text) => text.includes(pl.emptySlot))).toBe(true);
  });
});

describe('anulowanie', () => {
  it.each([
    { index: 0, actionId: 7, left: [pl.bush, 'Ziemniaki'] },
    { index: 1, actionId: 8, left: [pl.tallGrass, 'Ziemniaki'] },
    { index: 2, actionId: 9, left: [pl.tallGrass, pl.bush] },
  ])('miejsce $index: od razu wysyła czynność $actionId', ({ index, actionId, left }) => {
    const { store } = renderHud(farmWith({}, [CLEAR_GRASS, CLEAR_BUSH, SOW]));
    fireEvent.click(cancelIn(index));
    expect(sentCommands(store)).toEqual([{ type: 'cancelAction', actionId }]);
    const [first, second, third] = slotTexts();
    expect(first).toContain(left[0]);
    expect(second).toContain(left[1]);
    expect(third).toContain(pl.emptySlot);
  });

  it('oddaje energię na liczniku', () => {
    renderHud(farmWith({}, [CLEAR_GRASS, CLEAR_BUSH]));
    fireEvent.click(cancelIn(1));
    expect(counterValue(pl.energyIn('3:00'))).toBe('15/20');
  });

  it('przez 500 ms pomija kolejne kliknięcia, bo pod kursor wjechał następny wiersz', () => {
    const { store } = renderHud(farmWith({}, [CLEAR_GRASS, CLEAR_BUSH, SOW]));
    fireEvent.click(cancelIn(0));
    fireEvent.click(cancelIn(0));
    act(() => vi.advanceTimersByTime(499));
    fireEvent.click(cancelIn(0));
    expect(sentCommands(store)).toEqual([{ type: 'cancelAction', actionId: 7 }]);

    // Pominięte kliknięcie nie przedłuża przerwy.
    act(() => vi.advanceTimersByTime(1));
    fireEvent.click(cancelIn(0));
    expect(sentCommands(store)).toEqual([
      { type: 'cancelAction', actionId: 7 },
      { type: 'cancelAction', actionId: 8 },
    ]);
  });

  it('fokus zostaje w panelu, ale nie na przycisku następnej czynności', () => {
    renderHud(farmWith({}, [CLEAR_GRASS, CLEAR_BUSH]));
    const button = cancelIn(0);
    button.focus();
    fireEvent.click(button);
    expect(queuePanel().contains(document.activeElement)).toBe(true);
    expect(document.activeElement?.tagName).not.toBe('BUTTON');
  });

  it('gdy trwająca skończy się pod kursorem, klik nie anuluje następnej', () => {
    const { store } = renderHud(farmWith({}, [CLEAR_GRASS, CLEAR_BUSH]));
    tickAfter(store, 2 * MINUTE);
    expect(slotTexts()[0]).toContain(pl.bush);
    act(() => vi.advanceTimersByTime(150));
    fireEvent.click(cancelIn(0));
    act(() => vi.advanceTimersByTime(349));
    fireEvent.click(cancelIn(0));
    expect(sentCommands(store)).toEqual([]);

    act(() => vi.advanceTimersByTime(1));
    fireEvent.click(cancelIn(0));
    expect(sentCommands(store)).toEqual([{ type: 'cancelAction', actionId: 8 }]);
  });

  it('wciśnięcie na skończonej czynności nie dokończy się na następnej', () => {
    const { store } = renderHud(farmWith({}, [CLEAR_GRASS, CLEAR_BUSH]));
    const pressed = cancelIn(0);
    fireEvent.mouseDown(pressed);
    tickAfter(store, 2 * MINUTE);
    // Przeglądarka klika tylko element, na którym przycisk myszy wciśnięto i puszczono.
    expect(pressed.isConnected).toBe(false);
    expect(cancelIn(0)).not.toBe(pressed);
  });

  it('zwykłe odświeżenie nie wymienia przycisku ani nie zabiera mu fokusu', () => {
    const { store } = renderHud(farmWith({}, [CLEAR_GRASS, CLEAR_BUSH]));
    const button = cancelIn(0);
    button.focus();
    tickAfter(store, SECOND);
    expect(cancelIn(0)).toBe(button);
    expect(document.activeElement).toBe(button);
  });

  it.each([
    { name: 'następna czynność', actions: [CLEAR_GRASS, CLEAR_BUSH] },
    { name: 'puste miejsce', actions: [CLEAR_GRASS] },
  ])('po końcu czynności fokus przechodzi na panel: $name', ({ actions }) => {
    const { store } = renderHud(farmWith({}, actions));
    cancelIn(0).focus();
    tickAfter(store, 2 * MINUTE);
    expect(document.activeElement).toBe(queuePanel());
  });

  it('czynność dodaną do pustego miejsca można anulować od razu', () => {
    const { store } = renderHud(farmWith());
    act(() => {
      store.getState().submit({ type: 'clear', ...GRASS });
    });
    fireEvent.click(cancelIn(0));
    expect(sentCommands(store)).toEqual([
      { type: 'clear', ...GRASS },
      { type: 'cancelAction', actionId: 11 },
    ]);
  });

  it('w czasie ponawiania jest nieaktywne', () => {
    const { store } = renderHud(farmWith({}, [CLEAR_GRASS, CLEAR_BUSH]));
    const disabled = () => [cancelIn(0).disabled, cancelIn(1).disabled];
    expect(disabled()).toEqual([false, false]);
    act(() => store.setState({ connection: 'retrying' }));
    expect(disabled()).toEqual([true, true]);
    act(() => store.setState({ connection: 'ok' }));
    expect(disabled()).toEqual([false, false]);
  });
});

describe.each(['pl', 'en'] as const)('teksty: %s', (locale) => {
  const texts = TEXTS[locale];
  const inventory = {
    seeds: { grain: 2, potato: 0, carrot: 11, tomato: 4 },
    products: { grain: 5, potato: 3, carrot: 0, tomato: 12 },
  };

  it('energia, monety, poziom i kolejka', () => {
    renderHud(farmWith({ xp: 30 }, [CLEAR_GRASS, CLEAR_BUSH]), locale);
    expect(counterValue(texts.energyIn('3:00'))).toBe('13/20');
    expect(counterValue(texts.coins)).toBe('50');
    expect(screen.getByRole('progressbar', { name: new RegExp(texts.level(2)) })).toBeDefined();

    const [running, waiting, free] = slotTexts(texts.queue);
    expect(running).toContain(texts.clear);
    expect(running).toContain(texts.tallGrass);
    expect(waiting).toContain(texts.bush);
    expect(waiting?.match(texts.startsIn)?.[1]).toBe('2:00');
    expect(free).toContain(texts.emptySlot);
    const cancels = within(queuePanel(texts.queue)).getAllByRole('button', {
      name: new RegExp(`^${texts.cancel}: ${texts.clear}`),
    });
    expect(cancels).toHaveLength(2);
  });

  it('pełna energia', () => {
    renderHud(farmWith({ energy: { value: 20, regenFrom: T0 } }), locale);
    expect(counterValue(texts.energy)).toBe('20/20');
    expect(screen.queryByText(/\+1/)).toBeNull();
  });

  it('ekwipunek: nasiona i plony każdej uprawy, także zerowe', () => {
    renderHud(farmWith({ inventory }), locale);
    const panel = within(screen.getByRole('region', { name: texts.inventory }));
    const headers = panel.getAllByRole('columnheader').map(({ textContent }) => textContent);
    expect(headers.slice(-2)).toEqual([texts.seeds, texts.products]);
    const counts = texts.crops.map((crop) =>
      within(panel.getByRole('row', { name: new RegExp(crop) }))
        .getAllByRole('cell')
        .slice(-2)
        .map(({ textContent }) => textContent),
    );
    expect(counts).toEqual([
      ['2', '5'],
      ['0', '3'],
      ['11', '0'],
      ['4', '12'],
    ]);
  });
});

describe('stan bez farmy', () => {
  it('zniknięcie i powrót farmy nie psuje HUD', () => {
    const farm = farmWith({}, [CLEAR_GRASS]);
    const { store } = renderHud(farm);
    act(() => store.setState({ farm: null, base: null }));
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.queryByText('13/20')).toBeNull();

    act(() =>
      store.getState().applySnapshot({ farmId: 'farm', state: farm, revision: 2, serverTime: T0 }),
    );
    expect(counterValue(pl.energyIn('3:00'))).toBe('13/20');
    expect(slotTexts()[0]).toContain(pl.tallGrass);
  });
});

it('zegary nie są ogłaszane przez czytnik ekranu', () => {
  const { container } = renderHud(farmWith({}, [CLEAR_GRASS, CLEAR_BUSH]));
  expect(
    container.querySelectorAll('[aria-live], [role="status"], [role="alert"], [role="timer"]'),
  ).toHaveLength(0);
});
