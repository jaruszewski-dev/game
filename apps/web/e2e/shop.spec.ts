import { expect, type Page, test } from '@playwright/test';
import {
  choose,
  clickTile,
  EMPTY,
  GRASS,
  openGame,
  readFarm,
  registerWithFarm,
  SLOW,
} from './sparse-farm';

// Ceny i poziomy z docs/specs/04-ekonomia.md.
const MINUTE = 60_000;
const CLEAR = { type: 'clear' as const, ...GRASS };

test.describe.configure({ timeout: 180_000 });
test.use({ contextOptions: { reducedMotion: 'reduce' } });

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

const coins = (page: Page, label: string) =>
  page.locator('.ui-counter').filter({ hasText: label }).locator('.sr-only');

test.describe('pl', () => {
  test.use({ locale: 'pl-PL' });

  test('zakup w czasie pracy: monety 50 → 35, a nasiono od razu można zasiać', async ({ page }) => {
    await registerWithFarm(page, {
      objects: [
        { id: 1, type: 'obstacle', ...GRASS, obstacleId: 'tallGrass' },
        { id: 2, type: 'bed', ...EMPTY, crop: null },
      ],
      queue: {
        startedAt: Date.now(),
        nextActionId: 2,
        actions: [{ id: 1, energyCost: 1, durationMs: 30 * MINUTE, command: CLEAR }],
      },
    });
    await openGame(page);
    await expect(coins(page, 'Monety')).toHaveText('50');

    const open = page.getByRole('button', { name: 'Sklep', exact: true });
    await open.click();
    const shop = page.getByRole('dialog', { name: 'Sklep z nasionami' });
    await expect(shop).toBeFocused();
    const potatoes = shop.getByRole('listitem').filter({ hasText: 'Ziemniaki' });
    await expect(potatoes).toContainText('Od poziomu 2');
    await expect(potatoes.getByRole('button')).toHaveCount(0);

    await shop.getByRole('button', { name: 'Kup: Zboże' }).click();
    await expect(coins(page, 'Monety')).toHaveText('35');
    await expect(shop.getByRole('listitem').filter({ hasText: 'Zboże' })).toContainText('Masz: 1');
    await expect.poll(async () => (await readFarm(page)).revision, SLOW).toBe(1);
    expect((await readFarm(page)).state).toMatchObject({
      coins: 35,
      inventory: { seeds: { grain: 1, potato: 0, carrot: 0, tomato: 0 } },
      queue: { actions: [{ command: CLEAR }] },
    });

    await page.keyboard.press('Escape');
    await expect(shop).toHaveCount(0);
    await expect(open).toBeFocused();

    await choose(page, EMPTY, 'Zboże Masz: 1 Energia: 1 Czas: 0:30');
    await expect
      .poll(async () => (await readFarm(page)).state.queue.actions, SLOW)
      .toMatchObject([{ command: CLEAR }, { command: { type: 'sow', ...EMPTY, cropId: 'grain' } }]);
  });

  test('pełny ekwipunek: sklep i grządka mówią, co zrobić, a po sprzedaży zbiór się udaje', async ({
    page,
  }) => {
    const none = { grain: 0, potato: 0, carrot: 0, tomato: 0 };
    await registerWithFarm(page, {
      objects: [
        { id: 1, type: 'obstacle', ...GRASS, obstacleId: 'tallGrass' },
        { id: 2, type: 'bed', ...EMPTY, crop: { cropId: 'grain', grownAt: Date.now() } },
      ],
      inventory: { seeds: none, products: { ...none, potato: 30, carrot: 120 } },
    });
    await openGame(page);
    const full = 'Brak miejsca w ekwipunku. Sprzedaj plony albo zasiej nasiona.';

    await page.getByRole('button', { name: 'Sklep', exact: true }).click();
    const shop = page.getByRole('dialog', { name: 'Sklep z nasionami' });
    await expect(shop.getByText(full)).toBeVisible();
    await expect(shop.getByRole('button', { name: 'Kup: Zboże' })).toBeDisabled();
    await page.keyboard.press('Escape');

    await clickTile(page, EMPTY);
    await expect(page.getByText(full)).toBeVisible(SLOW);
    await expect(page.getByRole('button', { name: /^Zbierz plon/ })).toHaveCount(0);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Rynek', exact: true }).click();
    const market = page.getByRole('dialog', { name: 'Rynek' });
    const potatoes = market.getByRole('listitem').filter({ hasText: 'Ziemniaki' });
    await potatoes.getByRole('button', { name: 'Max' }).click();
    await potatoes.getByRole('button', { name: /^Sprzedaj za \d+: / }).click();
    await expect(market.getByRole('status')).toContainText('Sprzedano 30 × Ziemniaki', SLOW);
    await page.keyboard.press('Escape');

    await choose(page, EMPTY, 'Zbierz plon Energia: 0 Czas: 0:10');
    await expect
      .poll(async () => (await readFarm(page, MINUTE)).state.inventory.products, SLOW)
      .toEqual({ ...none, grain: 1, carrot: 120 });
  });
});

test.describe('en', () => {
  test.use({ locale: 'en-US' });

  test('trzy szybkie kliknięcia: zostaje 5 monet, są 3 nasiona, a „Buy” gaśnie', async ({
    page,
  }) => {
    await registerWithFarm(page, {}, 'en');
    await openGame(page, 'Winter map of the settlement');

    const open = page.getByRole('button', { name: 'Shop', exact: true });
    await open.click();
    const shop = page.getByRole('dialog', { name: 'Seed shop' });
    const potatoes = shop.getByRole('listitem').filter({ hasText: 'Potatoes' });
    await expect(potatoes).toContainText('From level 2');
    await expect(potatoes.getByRole('button')).toHaveCount(0);

    const buy = shop.getByRole('button', { name: 'Buy: Grain' });
    await buy.click({ clickCount: 3 });
    await expect(coins(page, 'Coins')).toHaveText('5');
    await expect(shop.getByRole('listitem').filter({ hasText: 'Grain' })).toContainText(
      'You have: 3',
    );
    await expect(buy).toBeDisabled();
    await expect.poll(async () => (await readFarm(page)).revision, SLOW).toBe(3);
    expect((await readFarm(page)).state).toMatchObject({
      coins: 5,
      inventory: { seeds: { grain: 3 } },
    });

    // Nieaktywny przycisk oddał fokus oknu, więc Esc nadal zamyka i wraca do „Shop”.
    await expect(shop).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(shop).toHaveCount(0);
    await expect(open).toBeFocused();
  });
});
