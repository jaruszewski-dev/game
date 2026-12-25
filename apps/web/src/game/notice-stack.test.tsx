// @vitest-environment jsdom
import { type Command, createFarmState, type FarmState } from '@osada/game-core';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import GamePage from '../app/game/page';
import { EntryActions } from '../components/landing/entry-actions';
import { messages } from '../messages';
import type { FarmStoreApi } from './farm-store';

// Cała strona gry, bo przycisk wylogowania i komunikaty leżą w różnych jej częściach.
// Zastąpione są tylko serwer i scena WebGL; atrapa sceny oddaje testom magazyn gry.
const game = vi.hoisted(() => ({ store: null as FarmStoreApi | null }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }));
vi.mock('./character/player', () => ({
  requirePlayer: async () => ({
    appearance: { gender: 'female', hairstyle: 'bun', hairColor: '#aa5522' },
  }),
}));
vi.mock('./scene/game-scene', async () => {
  const { useEffect } = await import('react');
  const { useFarmStore } = await import('./farm-store');
  return {
    default: function FakeScene({ onDrawnChange }: { onDrawnChange(drawn: boolean): void }) {
      game.store = useFarmStore();
      useEffect(() => onDrawnChange(true), [onDrawnChange]);
      return null;
    },
  };
});

const GRASS = { x: 0, y: 0 };
const EMPTY = { x: 3, y: 0 };
const VALID: Command = { type: 'clear', ...GRASS };

const TEXTS = {
  pl: {
    logOut: 'Wyloguj się',
    logoutError: 'Coś poszło nie tak. Spróbuj jeszcze raz za chwilę.',
    rateLimited: 'Za dużo prób. Ogrzej ręce i spróbuj za chwilę.',
    connection: 'Brak łączności z osadą. Próbujemy wysłać polecenie jeszcze raz.',
    noObstacle: 'Tu nie ma już czego oczyszczać.',
    tileNotEmpty: 'To pole jest zajęte. Najpierw je oczyść.',
    tryNow: 'Spróbuj teraz',
    dismiss: 'Zamknij komunikat',
    shop: 'Sklep',
  },
  en: {
    logOut: 'Log out',
    logoutError: 'Something went wrong. Try again in a moment.',
    rateLimited: 'Too many attempts. Warm your hands and try again in a moment.',
    connection: 'No connection to the settlement. Trying to send your order again.',
    noObstacle: 'There is nothing left to clear here.',
    tileNotEmpty: 'This tile is taken. Clear it first.',
    tryNow: 'Try now',
    dismiss: 'Close message',
    shop: 'Shop',
  },
};
type Locale = keyof typeof TEXTS;
const LOCALES: Locale[] = ['pl', 'en'];
const pl = TEXTS.pl;
const LOAD_ERROR = 'Nie udało się wczytać farmy';

type Reply = () => Response | Promise<Response>;
const offline: Reply = () => Promise.reject(new TypeError('fetch failed'));
const failed: Reply = () => Response.json({}, { status: 500 });
const tooMany: Reply = () => new Response(null, { status: 429 });

const server = {
  farm: failed,
  command: offline,
  signOut: failed,
  signOuts: 0,
};

const farm = (): FarmState => ({
  ...createFarmState(Date.now()),
  nextObjectId: 2,
  objects: [{ id: 1, type: 'obstacle', obstacleId: 'tallGrass', ...GRASS }],
});
const snapshot = (revision: number) =>
  Response.json({ farmId: 'farm', state: farm(), revision, serverTime: Date.now() });

/** React łączy trwające akcje, więc wisząca odpowiedź blokowałaby przycisk w następnych testach. */
const unanswered = new Set<(reply: Reply) => void>();

/** Odpowiedź, którą test wysyła sam: `send`. */
function held() {
  let send: (reply: Reply) => void = () => {};
  const response = new Promise<Response>((resolve) => {
    send = (reply) => resolve(Promise.resolve().then(reply));
  });
  unanswered.add(send);
  return { reply: () => response, send };
}

beforeEach(() => {
  game.store = null;
  Object.assign(server, {
    farm: () => snapshot(1),
    command: offline,
    signOut: failed,
    signOuts: 0,
  });
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    const path = String(input);
    if (path === '/api/farm') return server.farm();
    if (path === '/api/commands') return server.command();
    if (path === '/api/auth/sign-out') {
      server.signOuts += 1;
      return server.signOut();
    }
    throw new Error(`Nieoczekiwane żądanie: ${path}`);
  });
  vi.stubGlobal('matchMedia', () => ({
    matches: true,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(async () => {
  await act(async () => {
    for (const send of unanswered) send(failed);
  });
  unanswered.clear();
  cleanup();
  vi.unstubAllGlobals();
});

const show = (locale: Locale, children: ReactNode) =>
  render(
    <NextIntlClientProvider
      locale={locale}
      messages={messages[locale]}
      timeZone="UTC"
      onError={(error) => {
        throw error;
      }}
    >
      {children}
    </NextIntlClientProvider>,
  );

async function openGame(locale: Locale = 'pl') {
  show(locale, await GamePage());
  await screen.findByRole('button', { name: TEXTS[locale].shop });
}

const alerts = () => within(screen.getByRole('main')).queryAllByRole('alert');
/** Komunikaty od góry stosu do dołu. */
const notices = () =>
  alerts().map((alert) => alert.querySelector('.ui-error-title')?.textContent ?? '');
const expectNotices = (...expected: string[]) => waitFor(() => expect(notices()).toEqual(expected));

function notice(text: string): HTMLElement {
  const found = alerts().find(({ textContent }) => textContent?.includes(text));
  if (!found) throw new Error(`Brak komunikatu: ${text}`);
  return found;
}
const buttonIn = (text: string, name: string) => within(notice(text)).getByRole('button', { name });
const logOutButton = (locale: Locale = 'pl') =>
  screen.getByRole<HTMLButtonElement>('button', { name: TEXTS[locale].logOut });

/** Klik myszą w przeglądarce ustawia fokus na przycisku; `fireEvent` nie. */
function click(button: HTMLElement) {
  act(() => button.focus());
  fireEvent.click(button);
}
const dismiss = (text: string, locale: Locale = 'pl') =>
  click(buttonIn(text, TEXTS[locale].dismiss));

async function failLogOut(locale: Locale = 'pl') {
  const { signOuts } = server;
  await waitFor(() => expect(logOutButton(locale).disabled).toBe(false));
  click(logOutButton(locale));
  await waitFor(() => expect(server.signOuts).toBe(signOuts + 1));
  await waitFor(() => expect(logOutButton(locale).disabled).toBe(false));
}

function submit(command: Command) {
  const { store } = game;
  if (!store) throw new Error('Gra się nie wczytała');
  act(() => void store.getState().submit(command));
}
const breakRule = () => submit({ type: 'clear', ...EMPTY });
const breakOtherRule = () => submit({ type: 'till', ...GRASS });

/** Komenda łamie zasady, gdy poprzednia jest w drodze; potem znika łączność. */
async function breakRuleThenLoseConnection() {
  const answer = held();
  server.command = answer.reply;
  submit(VALID);
  breakRule();
  server.command = offline;
  await act(async () => answer.send(offline));
}

describe.each(LOCALES)('komunikaty: %s', (locale) => {
  const texts = TEXTS[locale];

  it('każdy pojedynczo: tekst i przyciski', async () => {
    await openGame(locale);
    expect(alerts()).toEqual([]);

    await failLogOut(locale);
    await expectNotices(texts.logoutError);
    expect(within(notice(texts.logoutError)).getAllByRole('button')).toHaveLength(1);
    dismiss(texts.logoutError, locale);
    await expectNotices();

    breakRule();
    await expectNotices(texts.noObstacle);
    expect(within(notice(texts.noObstacle)).getAllByRole('button')).toHaveLength(1);
    dismiss(texts.noObstacle, locale);
    await expectNotices();

    submit(VALID);
    await expectNotices(texts.connection);
    // Znika sam, gdy wróci łączność, więc nie da się go zamknąć.
    const buttons = within(notice(texts.connection)).getAllByRole('button');
    expect(buttons.map(({ textContent }) => textContent)).toEqual([texts.tryNow]);
  });

  it('trzy naraz: jeden stos, najnowszy na dole', async () => {
    await openGame(locale);
    await failLogOut(locale);
    await breakRuleThenLoseConnection();
    await expectNotices(texts.logoutError, texts.noObstacle, texts.connection);
  });

  it('nieudane wylogowanie podaje powód', async () => {
    server.signOut = tooMany;
    await openGame(locale);
    await failLogOut(locale);
    await expectNotices(texts.rateLimited);
  });
});

describe('stos', () => {
  it('wszystkie komunikaty mają jeden wspólny pojemnik, poza HUD i przyciskiem wylogowania', async () => {
    await openGame();
    await failLogOut();
    await breakRuleThenLoseConnection();
    await expectNotices(pl.logoutError, pl.noObstacle, pl.connection);

    const stacks = new Set(alerts().map((alert) => alert.closest('.fixed')));
    expect(stacks.size).toBe(1);
    const [stack] = stacks;
    if (!stack) throw new Error('Stos nie jest przypięty do ekranu');
    expect(stack.contains(logOutButton())).toBe(false);
    expect(stack.contains(screen.getByRole('button', { name: pl.shop }))).toBe(false);
    // Puste miejsce obok komunikatów przepuszcza kliknięcia do mapy, same komunikaty nie.
    expect(stack.classList).toContain('pointer-events-none');
    for (const alert of alerts()) {
      const nearest = alert.closest('.pointer-events-auto, .pointer-events-none');
      expect(nearest?.classList).toContain('pointer-events-auto');
    }
  });

  it('kolejność zależy od chwili pojawienia się, a nie od rodzaju', async () => {
    await openGame();
    await breakRuleThenLoseConnection();
    await failLogOut();
    await expectNotices(pl.noObstacle, pl.connection, pl.logoutError);
  });

  it('nowy powód zastępuje poprzedni i jako najnowszy trafia na dół', async () => {
    await openGame();
    breakRule();
    await failLogOut();
    await expectNotices(pl.noObstacle, pl.logoutError);
    breakOtherRule();
    await expectNotices(pl.logoutError, pl.tileNotEmpty);
  });

  // Element wstawiony od nowa czytnik ekranu ogłosiłby drugi raz.
  it('zmiany w stosie nie tworzą od nowa pozostałych komunikatów', async () => {
    await openGame();
    await failLogOut();
    const logoutError = notice(pl.logoutError);
    await breakRuleThenLoseConnection();
    await expectNotices(pl.logoutError, pl.noObstacle, pl.connection);
    const connection = notice(pl.connection);
    expect(notice(pl.logoutError)).toBe(logoutError);
    dismiss(pl.noObstacle);
    await expectNotices(pl.logoutError, pl.connection);
    expect(notice(pl.logoutError)).toBe(logoutError);
    expect(notice(pl.connection)).toBe(connection);
  });

  it('powrót łączności usuwa tylko komunikat o niej', async () => {
    await openGame();
    await breakRuleThenLoseConnection();
    await failLogOut();
    server.command = () => snapshot(2);
    click(buttonIn(pl.connection, pl.tryNow));
    await expectNotices(pl.noObstacle, pl.logoutError);
  });
});

describe('zamykanie', () => {
  it.each([
    { closed: pl.logoutError, left: [pl.noObstacle, pl.connection] },
    { closed: pl.noObstacle, left: [pl.logoutError, pl.connection] },
  ])('„$closed” znika sam, a fokus przechodzi do innego komunikatu', async ({ closed, left }) => {
    await openGame();
    await failLogOut();
    await breakRuleThenLoseConnection();
    await expectNotices(pl.logoutError, pl.noObstacle, pl.connection);
    dismiss(closed);
    await expectNotices(...left);
    const focused = document.activeElement;
    expect(focused?.tagName).toBe('BUTTON');
    expect(alerts().some((alert) => alert.contains(focused))).toBe(true);
  });

  it('po ostatnim błędzie wylogowania fokus wraca do przycisku wylogowania', async () => {
    await openGame();
    await failLogOut();
    await expectNotices(pl.logoutError);
    dismiss(pl.logoutError);
    await expectNotices();
    expect(document.activeElement).toBe(logOutButton());
  });

  it('po ostatnim komunikacie o komendzie fokus przechodzi do HUD albo otwartego okna', async () => {
    await openGame();
    const shop = screen.getByRole('button', { name: pl.shop });
    breakRule();
    await expectNotices(pl.noObstacle);
    dismiss(pl.noObstacle);
    await expectNotices();
    expect(document.activeElement).toBe(shop);

    click(shop);
    breakRule();
    await expectNotices(pl.noObstacle);
    dismiss(pl.noObstacle);
    await expectNotices();
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
  });

  it('komunikaty nie zabierają fokusu, gdy pojawiają się i znikają same', async () => {
    await openGame();
    await failLogOut();
    const shop = screen.getByRole('button', { name: pl.shop });
    act(() => shop.focus());
    await breakRuleThenLoseConnection();
    await expectNotices(pl.logoutError, pl.noObstacle, pl.connection);
    expect(document.activeElement).toBe(shop);
    server.command = () => snapshot(2);
    act(() => game.store?.getState().retryNow());
    await expectNotices(pl.logoutError, pl.noObstacle);
    expect(document.activeElement).toBe(shop);
  });
});

describe('ponowne wylogowanie', () => {
  it('od razu usuwa stary błąd, a nowy trafia na dół stosu', async () => {
    await openGame();
    await failLogOut();
    breakRule();
    await expectNotices(pl.logoutError, pl.noObstacle);

    const answer = held();
    server.signOut = answer.reply;
    click(logOutButton());
    await expectNotices(pl.noObstacle);
    expect(server.signOuts).toBe(2);
    await act(async () => answer.send(failed));
    await expectNotices(pl.noObstacle, pl.logoutError);
  });

  it('ten sam błąd po zamknięciu pokazuje się znowu', async () => {
    await openGame();
    await failLogOut();
    dismiss(pl.logoutError);
    await expectNotices();
    await failLogOut();
    await expectNotices(pl.logoutError);
  });
});

it('błąd wylogowania widać także wtedy, gdy farma się nie wczytała', async () => {
  server.farm = failed;
  show('pl', await GamePage());
  await screen.findByText(LOAD_ERROR);
  await failLogOut();
  await waitFor(() => expect(notices()).toHaveLength(2));
  expect(notices()).toEqual(expect.arrayContaining([LOAD_ERROR, pl.logoutError]));
  dismiss(pl.logoutError);
  await expectNotices(LOAD_ERROR);
});

it.each(LOCALES)('%s: poza grą błąd zostaje przy przycisku', async (locale) => {
  show(
    locale,
    <main>
      <EntryActions loggedIn />
    </main>,
  );
  await failLogOut(locale);
  await expectNotices(TEXTS[locale].logoutError);
  const alert = notice(TEXTS[locale].logoutError);
  expect(logOutButton(locale).closest('form')?.contains(alert)).toBe(true);
  expect(within(alert).queryAllByRole('button')).toEqual([]);
});
