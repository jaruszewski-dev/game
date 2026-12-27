import { randomUUID } from 'node:crypto';
import { createDb, user } from '@osada/db';
import { insertFarm, testDatabaseUrl } from '@osada/db/testing';
import { START_MAP, type TilePosition } from '@osada/game-data';
import { expect, type Page, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import type {} from '../src/game/scene/test-hook';
import { registerPlayer } from './player';
import { BUILDING_COUNTS, registerWithFarm } from './sparse-farm';

const MINUTE = 60_000;

// Programowy WebGL w CI rysuje wolno, więc limity są hojne, a czekanie zawsze na warunek.
const SLOW = { timeout: 60_000 };
test.describe.configure({ timeout: 180_000 });

// Niskie okno rysuje się szybciej, a bez animacji kamera staje od razu po puszczeniu myszy.
test.use({
  contextOptions: { reducedMotion: 'reduce' },
  viewport: { width: 1280, height: 360 },
});

const TEXTS = {
  pl: {
    scene: 'Zimowa mapa osady',
    loading: 'Odśnieżamy drogę do farmy…',
    errorTitle: 'Nie udało się wczytać farmy',
    error: 'Droga do osady zasypana. Sprawdź połączenie i spróbuj ponownie.',
    retry: 'Spróbuj ponownie',
  },
  en: {
    scene: 'Winter map of the settlement',
    loading: 'Clearing the road to your farm…',
    errorTitle: 'Could not load your farm',
    error: 'The road to the settlement is snowed in. Check your connection and try again.',
    retry: 'Try again',
  },
} as const;

/** Tyle przeszkód każdego rodzaju, ile jest na mapie startowej, oraz domek i pickup. */
const START_COUNTS: Record<string, number> = { ...BUILDING_COUNTS };
for (const { obstacleId } of START_MAP.obstacles) {
  START_COUNTS[obstacleId] = (START_COUNTS[obstacleId] ?? 0) + 1;
}

const modelCounts = (page: Page) => page.evaluate(() => window.__farmTest?.modelCounts());
const selectedTile = (page: Page) => page.evaluate(() => window.__farmTest?.selectedTile());

/** Paski czynności nad polami, bez paska poziomu z HUD. */
const actionBars = (page: Page) => page.getByRole('progressbar', { name: /^(?!Poziom|Level)/ });

async function tileOnScreen(page: Page, tile: TilePosition) {
  const point = await page.evaluate((at) => window.__farmTest?.tileToScreen(at), tile);
  if (!point) throw new Error('Brak window.__farmTest');
  return point;
}

async function clickTile(page: Page, tile: TilePosition) {
  const { x, y } = await tileOnScreen(page, tile);
  await page.mouse.click(x, y);
}

async function expectDrawn(page: Page, scene: string = TEXTS.pl.scene) {
  await expect(page.getByLabel(scene)).toBeVisible(SLOW);
}

test.describe('bez awarii', () => {
  test.use({ locale: 'pl-PL' });

  const errors: string[] = [];

  test.beforeEach(({ page }) => {
    errors.length = 0;
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    page.on('pageerror', (error) => errors.push(error.message));
  });

  test.afterEach(() => {
    expect(errors).toEqual([]);
  });

  test('widać farmę startową, kliknięcie wybiera pole, a przeciągnięcie nie', async ({ page }) => {
    await registerPlayer(page.request);
    await page.goto('/game');
    await expectDrawn(page);
    expect(await modelCounts(page)).toEqual(START_COUNTS);
    expect(await selectedTile(page)).toBeNull();

    const first = { x: 6, y: 20 };
    const second = { x: 2, y: 22 };
    await clickTile(page, first);
    await expect.poll(() => selectedTile(page), SLOW).toEqual(first);

    const { x, y } = await tileOnScreen(page, second);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 80, y + 20, { steps: 2 });
    await page.mouse.up();
    expect(await selectedTile(page)).toEqual(first);
    // Kamera naprawdę się przesunęła, więc to nie było zgubione kliknięcie.
    const moved = await tileOnScreen(page, second);
    expect(Math.hypot(moved.x - x, moved.y - y)).toBeGreaterThan(20);

    await clickTile(page, second);
    await expect.poll(() => selectedTile(page), SLOW).toEqual(second);
  });

  test('uprawa ma właściwy etap i rośnie bez odświeżania strony', async ({ page, baseURL }) => {
    await registerPlayer(page.request);
    const tile = { x: 6, y: 21 };
    let revision = 0;
    const send = async (command: object, offset: number) => {
      const response = await page.request.post('/api/commands', {
        headers: { origin: baseURL ?? '', 'x-test-clock-offset-ms': String(offset) },
        data: { commandId: randomUUID(), revision, command },
      });
      expect(response.status()).toBe(200);
      revision += 1;
    };
    // Czasy z docs/specs/01-rozgrywka.md: kopanie 5 min, sianie 30 s, zboże rośnie 10 min.
    const tilled = 5 * MINUTE;
    const sown = tilled + 30_000;
    await send({ type: 'till', ...tile }, 0);
    await send({ type: 'buySeeds', cropId: 'grain' }, 0);
    await send({ type: 'sow', ...tile, cropId: 'grain' }, tilled);

    await page.route('**/api/farm', (route) =>
      route.continue({
        headers: {
          ...route.request().headers(),
          'x-test-clock-offset-ms': String(sown + MINUTE),
        },
      }),
    );
    await page.goto('/game');
    await expectDrawn(page);
    expect(await modelCounts(page)).toEqual({ ...START_COUNTS, bed: 1, 'grain-sown': 1 });

    /** Przesuwa tylko zegar gracza: serwer nie dostaje nowego żądania. */
    const skip = (ms: number) =>
      page.evaluate((by) => {
        const now = Date.now;
        Date.now = () => now() + by;
      }, ms);
    await skip(4 * MINUTE);
    await expect
      .poll(() => modelCounts(page), SLOW)
      .toEqual({ ...START_COUNTS, bed: 1, 'grain-growing': 1 });
    await skip(6 * MINUTE);
    await expect
      .poll(() => modelCounts(page), SLOW)
      .toEqual({ ...START_COUNTS, bed: 1, 'grain-ready': 1 });
  });

  test('kliknięcie za krawędzią mapy 24×24 niczego nie wybiera', async ({ page }) => {
    await registerWithFarm(page);
    await page.goto('/game');
    await expectDrawn(page);

    // Oddalone do końca: z miejsca startu widać też wschodnią krawędź.
    const distance = () => page.evaluate(() => window.__farmTest?.view().distance ?? 0);
    const start = await distance();
    await page.mouse.move(640, 180);
    await expect(async () => {
      const before = await distance();
      await page.mouse.wheel(0, 1000);
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      expect(before).toBeGreaterThan(start);
      expect(await distance()).toBe(before);
    }).toPass(SLOW);

    for (const { inside, outside } of [
      { inside: { x: 23, y: 21 }, outside: { x: 24, y: 21 } },
      { inside: { x: 4, y: 23 }, outside: { x: 4, y: 24 } },
    ]) {
      // Najpierw pole na skraju: puste zaznaczenie po drugim kliknięciu nie jest wtedy zgubionym.
      await clickTile(page, inside);
      await expect.poll(() => selectedTile(page), SLOW).toEqual(inside);
      await clickTile(page, outside);
      await expect.poll(() => selectedTile(page), SLOW).toBeNull();
    }
  });

  test('farma zapisana na mapie 32×32 otwiera się jako nowa farma startowa', async ({ page }) => {
    const { email } = await registerPlayer(page.request);
    const crops = { grain: 4, potato: 0, carrot: 0, tomato: 0 };
    const now = Date.now();
    const db = createDb(testDatabaseUrl('e2e'));
    let oldId = '';
    try {
      const [owner] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
      if (!owner) throw new Error(`Brak konta ${email}`);
      const old = await insertFarm(db, {
        userId: owner.id,
        schemaVersion: 1,
        revision: 7,
        // Dosłowny zapis sprzed mapy 24×24, a nie wynik dzisiejszego kodu.
        state: {
          schemaVersion: 1,
          coins: 137,
          xp: 84,
          queueLimit: 3,
          energy: { value: 11, regenFrom: now },
          unlockedAreas: [{ x: 0, y: 0, width: 32, height: 32 }],
          nextObjectId: 4,
          objects: [
            { id: 1, type: 'obstacle', x: 5, y: 22, obstacleId: 'bush' },
            { id: 2, type: 'bed', x: 8, y: 23, crop: null },
            { id: 3, type: 'bed', x: 9, y: 23, crop: { cropId: 'carrot', grownAt: now } },
          ],
          inventory: { seeds: crops, products: crops },
          queue: { startedAt: now, nextActionId: 1, actions: [] },
        },
      });
      oldId = old.id;
    } finally {
      await db.$client.end();
    }

    await page.goto('/game');
    await expectDrawn(page);
    expect(await modelCounts(page)).toEqual(START_COUNTS);
    const farm = await (await page.request.get('/api/farm')).json();
    expect(farm.farmId).not.toBe(oldId);
    expect(farm).toMatchObject({
      revision: 0,
      state: {
        coins: 50,
        xp: 0,
        energy: { value: 20 },
        unlockedAreas: [{ x: 0, y: 0, width: 24, height: 24 }],
        inventory: { seeds: { grain: 0 }, products: { grain: 0 } },
      },
    });

    // Drugie wejście zastaje tę samą farmę.
    await page.reload();
    await expectDrawn(page);
    expect((await (await page.request.get('/api/farm')).json()).farmId).toBe(farm.farmId);
  });
});

test.describe('zmiana konta', () => {
  test.use({ locale: 'pl-PL' });

  test('po zalogowaniu innego konta w drugiej karcie widać jego farmę', async ({
    page,
    baseURL,
  }) => {
    await registerPlayer(page.request);
    const bought = await page.request.post('/api/commands', {
      headers: { origin: baseURL ?? '' },
      data: {
        commandId: randomUUID(),
        revision: 0,
        command: { type: 'buySeeds', cropId: 'grain' },
      },
    });
    expect(bought.status()).toBe(200);
    await page.goto('/game');
    await expectDrawn(page);

    // Ciasteczko jest wspólne dla kart, więc drugą kartę zastępują: wylogowanie i zapytania.
    await page.context().clearCookies();
    await registerPlayer(page.request);
    // Serwer podaje też wygląd nowej postaci.
    const refreshed = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/game' && response.ok(),
      SLOW,
    );
    await clickTile(page, { x: 3, y: 19 });
    await page.getByRole('button', { name: /Zrób grządkę/ }).click(SLOW);

    await expect(page.getByRole('main').getByRole('alert')).toContainText('inne konto', SLOW);
    await refreshed;
    await expect(actionBars(page)).toHaveCount(0);
    const farm = await (await page.request.get('/api/farm')).json();
    expect(farm).toMatchObject({ revision: 0, state: { coins: 50, queue: { actions: [] } } });

    // Następna komenda działa już na nowej farmie.
    await clickTile(page, { x: 3, y: 19 });
    await page.getByRole('button', { name: /Zrób grządkę/ }).click(SLOW);
    await expect(actionBars(page)).toHaveCount(1, SLOW);
    await expect
      .poll(async () => (await (await page.request.get('/api/farm')).json()).revision, SLOW)
      .toBe(1);
  });
});

for (const lang of ['pl', 'en'] as const) {
  const t = TEXTS[lang];

  test.describe(`awaria wczytywania: ${lang}`, () => {
    test.use({ locale: lang === 'pl' ? 'pl-PL' : 'en-US' });

    test('gracz widzi błąd, a ponowienie wczytuje farmę', async ({ page }) => {
      await registerPlayer(page.request, lang);
      let release = () => {};
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      let requests = 0;
      await page.route('**/api/farm', async (route) => {
        requests += 1;
        if (requests === 1) return route.fulfill({ status: 500, json: { code: 'INTERNAL' } });
        // Wstrzymane, żeby zobaczyć komunikat wczytywania.
        await held;
        return route.continue();
      });

      await page.goto('/game');
      const alert = page.getByRole('main').getByRole('alert');
      await expect(alert).toContainText(t.errorTitle, SLOW);
      await expect(alert).toContainText(t.error);

      await page.getByRole('button', { name: t.retry, exact: true }).click();
      await expect(page.getByRole('status')).toHaveText(t.loading);
      await expect(alert).toHaveCount(0);

      release();
      await expectDrawn(page, t.scene);
      await expect(page.getByRole('status')).toHaveCount(0);
      expect(await modelCounts(page)).toEqual(START_COUNTS);
      expect(requests).toBe(2);
    });
  });
}
