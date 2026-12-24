import { randomUUID } from 'node:crypto';
import { createDb, user } from '@osada/db';
import { insertFarm, testDatabaseUrl } from '@osada/db/testing';
import { createFarmState, type FarmState } from '@osada/game-core';
import type { TilePosition } from '@osada/game-data';
import { expect, type Page, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import type {} from '../src/game/scene/test-hook';
import { registerPlayer } from './player';

// Koszty i czasy z docs/specs/01-rozgrywka.md, XP z 04-ekonomia.md.
const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** Wysoka trawa, jak na mapie startowej. */
const GRASS = { x: 12, y: 23 };
/** Puste pole, jak na mapie startowej. */
const EMPTY = { x: 9, y: 23 };

// Programowy WebGL w CI rysuje wolno, więc limity są hojne, a czekanie zawsze na warunek.
const SLOW = { timeout: 60_000 };
test.describe.configure({ timeout: 180_000 });

// Niskie okno rysuje się szybciej.
test.use({
  locale: 'pl-PL',
  contextOptions: { reducedMotion: 'reduce' },
  viewport: { width: 1280, height: 360 },
});

/** Przeglądarka sama wypisuje nieudane żądania; test dopisuje tu te, które wywołał celowo. */
let simulated: RegExp[] = [];
let errors: string[] = [];

test.beforeEach(({ page }) => {
  simulated = [];
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`);
  });
  page.on('pageerror', (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual(simulated.map((pattern) => expect.stringMatching(pattern)));
});

const clockHeader = (offset: number) => ({ 'x-test-clock-offset-ms': String(offset) });

const modelCounts = (page: Page) => page.evaluate(() => window.__farmTest?.modelCounts());
const character = (page: Page) => page.evaluate(() => window.__farmTest?.character());

async function openGame(page: Page, scene = 'Zimowa mapa osady') {
  await page.goto('/game');
  await expect(page.getByLabel(scene)).toBeVisible(SLOW);
}

async function clickTile(page: Page, tile: TilePosition) {
  const point = await page.evaluate((at) => window.__farmTest?.tileToScreen(at), tile);
  if (!point) throw new Error('Brak window.__farmTest');
  await page.mouse.click(point.x, point.y);
  return point;
}

/** Klika pole, a potem czynność w menu, które się przy nim otworzy. */
async function choose(page: Page, tile: TilePosition, action: string) {
  await clickTile(page, tile);
  await page.getByRole('button', { name: action, exact: true }).click(SLOW);
}

const bar = (page: Page, name: string) => page.getByRole('progressbar', { name, exact: true });
/** Paski czynności nad polami, bez paska poziomu z HUD. */
const actionBars = (page: Page) => page.getByRole('progressbar', { name: /^(?!Poziom|Level)/ });

async function readFarm(page: Page, offset = 0) {
  const response = await page.request.get('/api/farm', { headers: clockHeader(offset) });
  expect(response.status()).toBe(200);
  return response.json();
}

/** Gracz z prawie pustą mapą: bez setek drzew scena rysuje się znacznie szybciej. */
async function registerWithFarm(
  page: Page,
  changes: Partial<FarmState> = {},
  locale: 'pl' | 'en' = 'pl',
) {
  const { email } = await registerPlayer(page.request, locale);
  const db = createDb(testDatabaseUrl('e2e'));
  try {
    const [owner] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
    if (!owner) throw new Error(`Brak konta ${email}`);
    const objects: FarmState['objects'] = [
      { id: 1, type: 'obstacle', ...GRASS, obstacleId: 'tallGrass' },
    ];
    await insertFarm(db, {
      userId: owner.id,
      state: { ...createFarmState(Date.now()), objects, ...changes },
    });
  } finally {
    await db.$client.end();
  }
}

/** Komenda spoza otwartej strony, np. z innego okna. */
async function sendFromElsewhere(page: Page, baseURL: string | undefined, command: object) {
  const response = await page.request.post('/api/commands', {
    headers: { origin: baseURL ?? '' },
    data: { commandId: randomUUID(), revision: 0, command },
  });
  expect(response.status()).toBe(200);
}

test('gracz oczyszcza pole, robi grządkę, sieje i zbiera bez odświeżania', async ({
  page,
  baseURL,
}) => {
  await registerWithFarm(page);
  await sendFromElsewhere(page, baseURL, { type: 'buySeeds', cropId: 'grain' });

  let offset = 0;
  /** Najpierw serwer, potem gracz: inaczej gra wyprzedziłaby serwer. */
  const skip = async (ms: number) => {
    offset += ms;
    await page.setExtraHTTPHeaders(clockHeader(offset));
    await page.clock.fastForward(ms);
  };
  /** Przed przesunięciem zegara gra musi już znać odpowiedź serwera na komendę. */
  const order = async (tile: TilePosition, action: string) => {
    const answered = page.waitForResponse('**/api/commands', SLOW);
    await choose(page, tile, action);
    const response = await answered;
    expect(response.status()).toBe(200);
    await response.finished();
  };
  let farmReads = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/farm') farmReads += 1;
  });
  await page.clock.install();
  await openGame(page);
  expect(await modelCounts(page)).toEqual({ tallGrass: 1 });

  await order(GRASS, 'Oczyść Energia: 1 Czas: 2:00');
  await expect(bar(page, 'Oczyszczanie')).toBeVisible(SLOW);
  await expect.poll(() => character(page), SLOW).toMatchObject({ animation: 'mow' });

  // Druga czynność czeka w kolejce i ma ruszyć sama.
  await order(EMPTY, 'Zrób grządkę Energia: 1 Czas: 5:00');
  await expect(bar(page, 'Oczyszczanie')).toBeVisible();
  await skip(2 * MINUTE);
  await expect(bar(page, 'Przygotowanie grządki')).toBeVisible(SLOW);
  await expect.poll(() => modelCounts(page), SLOW).toEqual({});

  await order(GRASS, 'Zrób grządkę Energia: 1 Czas: 5:00');
  await skip(10 * MINUTE);
  await expect.poll(() => modelCounts(page), SLOW).toEqual({ bed: 2 });

  await order(GRASS, 'Zboże Masz: 1 Energia: 1 Czas: 0:30');
  await expect(bar(page, 'Sianie')).toBeVisible(SLOW);
  await skip(30 * SECOND);
  await expect.poll(() => modelCounts(page), SLOW).toEqual({ bed: 2, 'grain-sown': 1 });

  await skip(10 * MINUTE);
  await expect.poll(() => modelCounts(page), SLOW).toEqual({ bed: 2, 'grain-ready': 1 });
  await order(GRASS, 'Zbierz plon Energia: 0 Czas: 0:10');
  await expect(bar(page, 'Zbiór')).toBeVisible(SLOW);
  await skip(10 * SECOND);
  await expect.poll(() => modelCounts(page), SLOW).toEqual({ bed: 2 });
  await expect(actionBars(page)).toHaveCount(0);

  // Wszystko powyżej gra policzyła sama; serwer ma dojść do tego samego.
  expect(farmReads).toBe(1);
  const { revision, state } = await readFarm(page, offset);
  expect(revision).toBe(6);
  expect(state).toMatchObject({
    coins: 35,
    xp: 4,
    inventory: { seeds: { grain: 0 }, products: { grain: 1 } },
    queue: { actions: [] },
  });
  expect(state.objects).toHaveLength(2);
  for (const tile of [GRASS, EMPTY]) {
    expect(state.objects).toContainEqual(
      expect.objectContaining({ ...tile, type: 'bed', crop: null }),
    );
  }
});

test('zgubiona odpowiedź: ponowiona komenda wykonuje się raz', async ({ page }) => {
  await registerWithFarm(page);
  await openGame(page);

  const sent: unknown[] = [];
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/commands', async (route) => {
    sent.push(route.request().postDataJSON());
    if (sent.length === 1) {
      const response = await route.fetch();
      expect(response.status()).toBe(200);
      return route.abort();
    }
    // Wstrzymane, żeby zobaczyć komunikat o ponawianiu.
    await held;
    return route.continue();
  });
  simulated = [/ERR_FAILED .*\/api\/commands$/];

  await choose(page, EMPTY, 'Zrób grządkę Energia: 1 Czas: 5:00');
  const alert = page.getByRole('main').getByRole('alert');
  await expect(alert).toContainText('Brak łączności z osadą.', SLOW);
  await expect(bar(page, 'Przygotowanie grządki')).toBeVisible();
  release();
  await expect(alert).toHaveCount(0, SLOW);
  await expect(bar(page, 'Przygotowanie grządki')).toBeVisible();

  expect(sent).toHaveLength(2);
  expect(sent[1]).toEqual(sent[0]);
  const { revision, state } = await readFarm(page);
  expect(revision).toBe(1);
  expect(state).toMatchObject({ energy: { value: 19 } });
  expect(state.queue.actions).toHaveLength(1);
});

test.describe('z animacjami', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('postać dochodzi do pola, a odświeżenie zachowuje postęp', async ({ page }) => {
    await registerWithFarm(page);
    await openGame(page);
    const before = await character(page);
    expect(before).toMatchObject({ animation: 'idle' });

    const stored = page.waitForResponse('**/api/commands', SLOW);
    await choose(page, GRASS, 'Oczyść Energia: 1 Czas: 2:00');
    expect((await stored).status()).toBe(200);
    await expect.poll(() => character(page), SLOW).toMatchObject({ animation: 'mow' });
    const working = await character(page);
    // Trawa jest 5 pól na wschód od miejsca startu.
    expect((working?.x ?? 0) - (before?.x ?? 0)).toBeGreaterThan(4);

    // Minuta mija tylko na serwerze, więc pasek od zera zdradziłby zgubiony postęp.
    await page.setExtraHTTPHeaders(clockHeader(MINUTE));
    await openGame(page);
    const progress = bar(page, 'Oczyszczanie');
    await expect(progress).toBeVisible(SLOW);
    await expect(progress).toHaveAttribute('aria-valuemax', String(2 * MINUTE));
    const elapsed = Number(await progress.getAttribute('aria-valuenow'));
    expect(elapsed).toBeGreaterThanOrEqual(MINUTE);
    expect(elapsed).toBeLessThan(2 * MINUTE);
    const restored = await character(page);
    expect(restored).toMatchObject({ animation: 'mow' });
    expect(restored?.x).toBeCloseTo(working?.x ?? 0);
    expect(restored?.z).toBeCloseTo(working?.z ?? 0);
  });
});

for (const { lang, locale, scene, till, clearing, message } of [
  {
    lang: 'pl',
    locale: 'pl-PL',
    scene: 'Zimowa mapa osady',
    till: 'Zrób grządkę Energia: 1 Czas: 5:00',
    clearing: 'Oczyszczanie',
    message: 'Farma zmieniła się w innym oknie. Pokazujemy jej aktualny stan.',
  },
  {
    lang: 'en',
    locale: 'en-US',
    scene: 'Winter map of the settlement',
    till: 'Build a bed Energy: 1 Time: 5:00',
    clearing: 'Clearing',
    message: 'Your farm changed in another window. This is its current state.',
  },
] as const) {
  test.describe(`konflikt: ${lang}`, () => {
    test.use({ locale });

    test('gracz widzi komunikat i stan z serwera', async ({ page, baseURL }) => {
      await registerWithFarm(page, {}, lang);
      await openGame(page, scene);
      await sendFromElsewhere(page, baseURL, { type: 'clear', ...GRASS });
      simulated = [/status of 409 .*\/api\/commands$/];

      await choose(page, EMPTY, till);

      await expect(page.getByRole('main').getByRole('alert')).toContainText(message, SLOW);
      // Przewidziana grządka znika, a widać czynność z innego okna.
      await expect(actionBars(page)).toHaveCount(1);
      await expect(bar(page, clearing)).toBeVisible(SLOW);
      const { revision, state } = await readFarm(page);
      expect(revision).toBe(1);
      expect(state.queue.actions).toEqual([
        expect.objectContaining({ command: { type: 'clear', ...GRASS } }),
      ]);
    });
  });
}

test.describe('najmniejszy obsługiwany ekran', () => {
  const size = { width: 1280, height: 720 };
  test.use({ viewport: size });

  test('najwyższe menu w rogu mieści się na ekranie, a Esc je zamyka', async ({ page }) => {
    /** Pole przy prawym dolnym rogu ekranu w widoku z początku gry. */
    const corner = { x: 14, y: 31 };
    await registerWithFarm(page, {
      // Poziom 5, więc wolno siać wszystko.
      xp: 250,
      objects: [{ id: 1, type: 'bed', ...corner, crop: null }],
      inventory: {
        seeds: { grain: 1, potato: 1, carrot: 1, tomato: 1 },
        products: { grain: 0, potato: 0, carrot: 0, tomato: 0 },
      },
    });
    await openGame(page);

    const { x, y } = await clickTile(page, corner);
    expect(x).toBeGreaterThan(size.width - 150);
    expect(y).toBeGreaterThan(size.height - 200);
    const seeds = page.getByRole('button', { name: /Masz: 1/ });
    await expect(seeds).toHaveCount(4, SLOW);
    for (const button of [
      page.getByRole('button', { name: 'Zamknij menu' }),
      ...(await seeds.all()),
    ]) {
      await expect(button).toBeInViewport({ ratio: 1 });
    }

    await page.keyboard.press('Escape');
    await expect(seeds).toHaveCount(0);
    expect(await page.evaluate(() => window.__farmTest?.selectedTile())).toBeNull();
    expect(await readFarm(page)).toMatchObject({ revision: 0, state: { queue: { actions: [] } } });
  });
});
