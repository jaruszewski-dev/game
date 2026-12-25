import { expect, type Locator, type Page, test } from '@playwright/test';
import {
  choose,
  clickTile,
  clockHeader,
  EMPTY,
  GRASS,
  openGame,
  readFarm,
  registerWithFarm,
  SLOW,
} from './sparse-farm';

// Koszty i czasy z docs/specs/01-rozgrywka.md.
const SECOND = 1000;
const MINUTE = 60 * SECOND;

const CLEAR = {
  id: 1,
  energyCost: 1,
  durationMs: 2 * MINUTE,
  command: { type: 'clear', ...GRASS },
};
const TILL = {
  id: 2,
  energyCost: 1,
  durationMs: 5 * MINUTE,
  command: { type: 'till', ...EMPTY },
};

test.describe.configure({ timeout: 180_000 });
test.use({ locale: 'pl-PL', contextOptions: { reducedMotion: 'reduce' } });

let errors: string[] = [];

test.beforeEach(({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const panel = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const cancelButton = (page: Page, action: string) =>
  page.getByRole('button', { name: `Anuluj: ${action}`, exact: true });

/** Wykonuje czynność gracza i czeka, aż serwer przyjmie jej komendę. */
async function confirmed(page: Page, act: () => Promise<unknown>) {
  const answered = page.waitForResponse('**/api/commands', SLOW);
  await act();
  expect((await answered).status()).toBe(200);
}

/** Zatrzymuje zegar strony i rysowanie sceny: wynik nie zależy od szybkości maszyny. */
async function freeze(page: Page) {
  await page.clock.pauseAt((await page.evaluate(() => Date.now())) + 10 * SECOND);
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`Nie widać: ${locator}`);
  return box;
}

async function centerOf(locator: Locator) {
  const { x, y, width, height } = await boxOf(locator);
  return { x: x + width / 2, y: y + height / 2 };
}

const HUD_NAMES = {
  pl: { queue: 'Kolejka', inventory: 'Ekwipunek', language: 'Język' },
  en: { queue: 'Queue', inventory: 'Inventory', language: 'Language' },
};

const hudParts = async (page: Page, names: (typeof HUD_NAMES)['pl']) => [
  page.getByRole('main').locator('form').getByRole('button'),
  page.getByRole('form', { name: names.language }),
  ...(await page.locator('.ui-counter').all()),
  page.locator('.ui-progress[data-floating]').filter({ hasText: /XP/ }),
  panel(page, names.queue),
  panel(page, names.inventory),
];

/** Każda część jest cała na ekranie i żadna nie zachodzi na inną. */
async function expectApart(parts: Locator[]) {
  for (const part of parts) await expect(part).toBeInViewport({ ratio: 1 });
  const boxes = await Promise.all(parts.map(boxOf));
  const overlaps = boxes.flatMap((a, i) =>
    boxes
      .slice(i + 1)
      .filter(
        (b) =>
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height,
      )
      .map((b) => [a, b]),
  );
  expect(overlaps).toEqual([]);
}

test('czynność zabiera energię, a anulowanie trwającej i czekającej ją zwraca', async ({
  page,
}) => {
  // Zegar gracza spóźnia się o godzinę: odliczanie musi iść według serwera.
  const offset = 60 * MINUTE;
  await registerWithFarm(page);
  await page.setExtraHTTPHeaders(clockHeader(offset));
  await openGame(page);

  const energy = page.locator('.ui-counter').filter({ hasText: 'Energia' });
  const label = energy.locator('.ui-counter-label');
  const slots = panel(page, 'Kolejka').getByRole('listitem');
  const expectEnergy = async (value: number) => {
    await expect(energy).toContainText(`${value}/20`);
    // Przy pełnej energii nie ma na co czekać.
    await expect(label).toHaveText(value === 20 ? 'Energia' : /^Energia · \+1 za [0-3]:\d\d$/);
    const { state } = await readFarm(page, offset);
    expect(state.energy.value).toBe(value);
    return state;
  };

  await expect(slots).toHaveText(['Wolne miejsce', 'Wolne miejsce', 'Wolne miejsce']);
  await expectEnergy(20);

  await confirmed(page, () => choose(page, GRASS, 'Oczyść Energia: 1 Czas: 2:00'));
  await expectEnergy(19);
  await expect(slots.nth(0)).toHaveText(/^OczyszczanieWysoka trawa[0-2]:\d\d$/);

  await confirmed(page, () => choose(page, EMPTY, 'Zrób grządkę Energia: 1 Czas: 5:00'));
  await expectEnergy(18);
  await expect(slots.nth(1)).toHaveText(/^Przygotowanie grządkiPoczątek za [0-2]:\d\d$/);

  await confirmed(page, () => cancelButton(page, 'Przygotowanie grządki').click());
  const { queue } = await expectEnergy(19);
  expect(queue.actions).toEqual([expect.objectContaining({ command: CLEAR.command })]);
  await expect(slots.nth(1)).toHaveText('Wolne miejsce');

  await confirmed(page, () => cancelButton(page, 'Oczyszczanie, wysoka trawa').click());
  expect((await expectEnergy(20)).queue.actions).toEqual([]);
});

test('klik w kończącą się czynność nie anuluje następnej, która wjeżdża pod kursor', async ({
  page,
}) => {
  const now = Date.now();
  await registerWithFarm(page, {
    energy: { value: 18, regenFrom: now },
    queue: { startedAt: now, nextActionId: 3, actions: [CLEAR, TILL] },
  });
  await page.clock.install();
  await openGame(page);

  let commands = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/commands') commands += 1;
  });
  await freeze(page);
  const next = cancelButton(page, 'Przygotowanie grządki');
  const point = await centerOf(cancelButton(page, 'Oczyszczanie, wysoka trawa'));
  await page.mouse.move(point.x, point.y);
  await page.mouse.down();
  await page.setExtraHTTPHeaders(clockHeader(2 * MINUTE));
  await page.clock.fastForward(2 * MINUTE);
  await expect(cancelButton(page, 'Oczyszczanie, wysoka trawa')).toHaveCount(0);
  expect(await centerOf(next)).toEqual(point);

  // Wciśnięcie sprzed zmiany, a potem spóźniony klik.
  await page.mouse.up();
  await page.mouse.click(point.x, point.y);
  await expect(next).toBeVisible();
  expect(commands).toBe(0);

  // Po chwili ten sam przycisk znowu działa.
  await page.clock.runFor(SECOND);
  await confirmed(page, () => page.mouse.click(point.x, point.y));
  await expect(next).toHaveCount(0);
  expect(commands).toBe(1);
  expect((await readFarm(page, 2 * MINUTE)).state.queue.actions).toEqual([]);
});

test('klik i kółko myszy na HUD nie ruszają wybranego pola ani kamery', async ({ page }) => {
  await registerWithFarm(page);
  await openGame(page);
  await clickTile(page, EMPTY);
  const view = () =>
    page.evaluate(
      (tile) => ({
        selected: window.__farmTest?.selectedTile(),
        at: window.__farmTest?.tileToScreen(tile),
      }),
      GRASS,
    );
  await expect.poll(async () => (await view()).selected, SLOW).toEqual(EMPTY);
  const before = await view();

  for (const part of [
    page.locator('.ui-counter').filter({ hasText: 'Monety' }),
    panel(page, 'Kolejka'),
    panel(page, 'Ekwipunek'),
  ]) {
    const { x, y } = await centerOf(part);
    await page.mouse.click(x, y);
    await page.mouse.wheel(0, -300);
    // Kółko działa z opóźnieniem: kamera miałaby dwie klatki, żeby się ruszyć.
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    expect(await view()).toEqual(before);
  }

  // To samo kółko nad mapą przybliża, więc wcześniej naprawdę zatrzymał je HUD.
  await page.mouse.move(1240, 690);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await view()).at, SLOW).not.toEqual(before.at);
});

test('zmiana języka zachowuje kolejkę, a panele nie nachodzą na siebie', async ({ page }) => {
  const now = Date.now();
  const bed = { x: 10, y: 25 };
  // Najdłuższe nazwy i duże liczby.
  await registerWithFarm(page, {
    coins: 99_999,
    xp: 249,
    energy: { value: 17, regenFrom: now },
    objects: [
      { id: 1, type: 'obstacle', ...GRASS, obstacleId: 'deadTree' },
      { id: 2, type: 'bed', ...bed, crop: null },
    ],
    queue: {
      startedAt: now,
      nextActionId: 4,
      actions: [
        { ...CLEAR, durationMs: 30 * MINUTE },
        TILL,
        {
          id: 3,
          energyCost: 1,
          durationMs: 30 * SECOND,
          command: { type: 'sow', ...bed, cropId: 'tomato' },
        },
      ],
    },
  });
  await page.clock.install();
  await openGame(page);
  // Duży obraz mapy rysuje się wolno, a tu liczą się tylko panele.
  await freeze(page);
  const { queue } = (await readFarm(page)).state;
  expect(queue.actions).toHaveLength(3);

  const expectLayout = async (names: (typeof HUD_NAMES)['pl']) => {
    const slots = panel(page, names.queue).getByRole('listitem');
    const parts = await hudParts(page, names);
    expect(parts).toHaveLength(7);
    for (const size of [
      { width: 1280, height: 720 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(size);
      await expectApart(parts);
      // Zawinięty napis nie wychodzi ze swojego miejsca w kolejce.
      for (const slot of await slots.all()) {
        const text = await boxOf(slot.locator('div').first());
        expect(text.height).toBeLessThanOrEqual((await boxOf(slot)).height);
      }
    }
  };

  await expect(panel(page, 'Kolejka').getByRole('listitem')).toHaveText([
    /^OczyszczanieUschnięte drzewo/,
    /^Przygotowanie grządki/,
    /^SianiePomidory/,
  ]);
  await expectLayout(HUD_NAMES.pl);

  await page.getByRole('button', { name: 'English' }).click();
  await expect(panel(page, 'Queue').getByRole('listitem')).toHaveText(
    [/^ClearingDead tree/, /^Tilling/, /^SowingTomatoes/],
    SLOW,
  );
  await expectLayout(HUD_NAMES.en);
  expect((await readFarm(page)).state.queue).toEqual(queue);
});

for (const { lang, locale, scene, till, logOut, connection, logoutError, dismiss } of [
  {
    lang: 'pl',
    locale: 'pl-PL',
    scene: 'Zimowa mapa osady',
    till: 'Zrób grządkę Energia: 1 Czas: 5:00',
    logOut: 'Wyloguj się',
    connection: 'Brak łączności z osadą.',
    logoutError: 'Coś poszło nie tak.',
    dismiss: 'Zamknij komunikat',
  },
  {
    lang: 'en',
    locale: 'en-US',
    scene: 'Winter map of the settlement',
    till: 'Build a bed Energy: 1 Time: 5:00',
    logOut: 'Log out',
    connection: 'No connection to the settlement.',
    logoutError: 'Something went wrong.',
    dismiss: 'Close message',
  },
] as const) {
  test.describe(`bez łączności: ${lang}`, () => {
    test.use({ locale });

    test('nieudane wylogowanie pokazuje oba komunikaty, osobno i poza HUD', async ({ page }) => {
      await registerWithFarm(page, {}, lang);
      await page.clock.install();
      await openGame(page, scene);
      // Tylko serwer gry: `setOffline` odciąłby też pliki dźwięku pobierane po pierwszym kliknięciu.
      await page.route('**/api/**', (route) => route.abort('internetdisconnected'));
      const notices = page.getByRole('main').getByRole('alert');
      await choose(page, EMPTY, till);
      await expect(notices).toContainText([connection], SLOW);
      // Zatrzymany zegar wstrzymuje też ponawianie komendy.
      await freeze(page);

      const button = page.getByRole('button', { name: logOut, exact: true });
      await button.click();
      await expect(notices).toContainText([connection, logoutError]);
      await expectApart([
        ...(await hudParts(page, HUD_NAMES[lang])),
        notices.first(),
        notices.last(),
      ]);

      await notices.last().getByRole('button', { name: dismiss }).click();
      await expect(notices).toContainText([connection]);
      await expect(notices).toHaveCount(1);

      // Przeglądarka sama wypisuje żądania, którym test odciął łączność.
      const offline = /^Failed to load resource: net::ERR_INTERNET_DISCONNECTED$/;
      expect(errors.length).toBeGreaterThan(0);
      errors = errors.filter((message) => !offline.test(message));
    });
  });
}
