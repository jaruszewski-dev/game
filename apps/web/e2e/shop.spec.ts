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

  test('farma sprzed limitu: nic nie traci, sieje i sprzedaje, a zakup czeka na miejsce', async ({
    page,
  }) => {
    // 6 slotów, każdy niepełny; poziom i monety pozwalają kupić zboże i ziemniaki.
    const seeds = { grain: 2, potato: 1, carrot: 1, tomato: 0 };
    const products = { grain: 1, potato: 1, carrot: 5, tomato: 0 };
    await registerWithFarm(page, {
      xp: 30,
      objects: [
        { id: 1, type: 'obstacle', ...GRASS, obstacleId: 'tallGrass' },
        { id: 2, type: 'bed', ...EMPTY, crop: null },
      ],
      inventory: { seeds, products },
    });
    await openGame(page);
    const inventory = page.getByRole('region', { name: 'Ekwipunek', exact: true });
    await expect(inventory.getByRole('row', { name: 'Zboże 2 1' })).toBeVisible();
    await expect(inventory.getByRole('row', { name: 'Marchew 1 5' })).toBeVisible();

    const openShop = page.getByRole('button', { name: 'Sklep', exact: true });
    const shop = page.getByRole('dialog', { name: 'Sklep z nasionami' });
    const buyGrain = shop.getByRole('button', { name: 'Kup: Zboże' });
    await openShop.click();
    await expect(
      shop.getByText('Brak miejsca w ekwipunku. Sprzedaj plony albo zasiej nasiona.'),
    ).toBeVisible();
    await expect(buyGrain).toBeDisabled();
    await expect(shop.getByRole('button', { name: 'Kup: Ziemniaki' })).toBeDisabled();
    await page.keyboard.press('Escape');

    await choose(page, EMPTY, 'Zboże Masz: 2 Energia: 1 Czas: 0:30');
    await expect.poll(async () => (await readFarm(page)).revision, SLOW).toBe(1);

    await page.getByRole('button', { name: 'Rynek', exact: true }).click();
    const market = page.getByRole('dialog', { name: 'Rynek' });
    const carrots = market.getByRole('listitem').filter({ hasText: 'Marchew' });
    await carrots.getByRole('button', { name: 'Max' }).click();
    await carrots.getByRole('button', { name: /^Sprzedaj za \d+: / }).click();
    await expect(market.getByRole('status')).toContainText('Sprzedano 5 × Marchew', SLOW);
    await page.keyboard.press('Escape');

    await openShop.click();
    await buyGrain.click(SLOW);
    await expect.poll(async () => (await readFarm(page)).revision, SLOW).toBe(3);
    expect((await readFarm(page, MINUTE)).state).toMatchObject({
      objects: [{ id: 1 }, { id: 2, crop: { cropId: 'grain' } }],
      inventory: { seeds, products: { ...products, carrot: 0 } },
    });
  });
});

test.describe('en', () => {
  test.use({ locale: 'en-US' });

  test('dokłada do niepełnego stosu, a siane nasiono trzyma miejsce aż do anulowania', async ({
    page,
  }) => {
    const none = { grain: 0, potato: 0, carrot: 0, tomato: 0 };
    await registerWithFarm(
      page,
      {
        xp: 30,
        coins: 100,
        objects: [
          { id: 1, type: 'obstacle', ...GRASS, obstacleId: 'tallGrass' },
          { id: 2, type: 'bed', ...EMPTY, crop: null },
        ],
        inventory: { seeds: { ...none, grain: 29 }, products: { ...none, carrot: 120 } },
        // Długa czynność na początku: siane nasiono czeka w kolejce niezależnie od maszyny.
        queue: {
          startedAt: Date.now(),
          nextActionId: 2,
          actions: [{ id: 1, energyCost: 1, durationMs: 30 * MINUTE, command: CLEAR }],
        },
      },
      'en',
    );
    await openGame(page, 'Winter map of the settlement');
    const someFull = 'There is no room for some seeds. Sell crops or sow seeds.';
    const full = 'Your inventory is full. Sell crops or sow seeds.';

    const openShop = page.getByRole('button', { name: 'Shop', exact: true });
    const shop = page.getByRole('dialog', { name: 'Seed shop' });
    const grain = shop.getByRole('listitem').filter({ hasText: 'Grain' });
    const buyGrain = shop.getByRole('button', { name: 'Buy: Grain' });
    await openShop.click();
    await expect(shop.getByText(someFull)).toBeVisible();
    await expect(shop.getByRole('button', { name: 'Buy: Potatoes' })).toBeDisabled();
    await buyGrain.click();
    await expect(shop.getByText(full)).toBeVisible();
    await expect(shop.getByText(someFull)).toHaveCount(0);
    await expect(buyGrain).toBeDisabled();
    await page.keyboard.press('Escape');

    await choose(page, EMPTY, 'Grain You have: 30 Energy: 1 Time: 0:30');
    const cancel = page.getByRole('button', { name: /^Cancel: Sowing/ });
    await expect(cancel).toBeVisible(SLOW);
    await openShop.click();
    await expect(grain).toContainText('You have: 29');
    await expect(buyGrain).toBeDisabled();
    await expect(shop.getByText(full)).toBeVisible();
    await page.keyboard.press('Escape');

    await cancel.click();
    await expect.poll(async () => (await readFarm(page)).revision, SLOW).toBe(3);
    expect((await readFarm(page)).state).toMatchObject({
      coins: 85,
      inventory: { seeds: { grain: 30 }, products: { carrot: 120 } },
      queue: { actions: [{ command: CLEAR }] },
    });
  });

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
