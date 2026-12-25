import type { CropId } from '@osada/game-data';
import { expect, type Page, test } from '@playwright/test';
import type { MarketResponse } from '../src/game/farm-api';
import { clockHeader, openGame, readFarm, registerWithFarm, SLOW } from './sparse-farm';

// Ceny i zasady rynku z docs/specs/04-ekonomia.md.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const NONE = { grain: 0, potato: 0, carrot: 0, tomato: 0 };
const NAMES = {
  pl: { grain: 'Zboże', potato: 'Ziemniaki', carrot: 'Marchew', tomato: 'Pomidory' },
  en: { grain: 'Grain', potato: 'Potatoes', carrot: 'Carrots', tomato: 'Tomatoes' },
};
const TRENDS = {
  pl: { up: 'W górę od poprzedniej godziny', down: 'W dół od poprzedniej godziny' },
  en: { up: 'Up since the previous hour', down: 'Down since the previous hour' },
};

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

/** Przesunięcie do piątej minuty przyszłej godziny: prawdziwa pełna godzina nic nie zmienia. */
const earlyInHour = (hours = 1) => {
  const now = Date.now();
  return (Math.floor(now / HOUR) + hours) * HOUR + 5 * MINUTE - now;
};

async function readPrices(page: Page, offset: number) {
  const response = await page.request.get('/api/market', { headers: clockHeader(offset) });
  expect(response.status()).toBe(200);
  const { market }: MarketResponse = await response.json();
  return market.crops;
}

/** Szuka godziny i uprawy, której cena zmieni się godzinę później; wtedy różni się też zapłata. */
async function findPriceChange(page: Page) {
  const start = earlyInHour();
  let before = await readPrices(page, start);
  for (let hour = 1; hour <= 24; hour++) {
    const after = await readPrices(page, start + hour * HOUR);
    for (const cropId of Object.keys(before) as CropId[]) {
      const [oldPrice, newPrice] = [before[cropId].price, after[cropId].price];
      if (oldPrice === newPrice) continue;
      const trend: 'up' | 'down' = newPrice > oldPrice ? 'up' : 'down';
      return { offset: start + (hour - 1) * HOUR, cropId, oldPrice, newPrice, trend };
    }
    before = after;
  }
  throw new Error('Ceny nie zmieniły się przez dobę');
}

const totalOf = async (name: Promise<string | null>) => Number((await name)?.match(/\d+/)?.[0]);

test.describe('pl', () => {
  test.use({ locale: 'pl-PL' });

  test('od 0 monet: sprzedaż całego zboża daje monety na nowe nasiono', async ({ page }) => {
    const offset = earlyInHour();
    await registerWithFarm(page, {
      coins: 0,
      inventory: { seeds: NONE, products: { ...NONE, grain: 5 } },
    });
    await page.setExtraHTTPHeaders(clockHeader(offset));
    await openGame(page);
    await expect(coins(page, 'Monety')).toHaveText('0');

    const open = page.getByRole('button', { name: 'Rynek', exact: true });
    await open.click();
    const market = page.getByRole('dialog', { name: 'Rynek' });
    await expect(market).toBeFocused();
    await expect(market.getByText(/^Nowe ceny za 5\d:\d\d$/)).toBeVisible();
    await expect(market.getByRole('listitem')).toHaveCount(4);
    for (const name of ['Ziemniaki', 'Marchew', 'Pomidory']) {
      const row = market.getByRole('listitem').filter({ hasText: name });
      await expect(row).toContainText('Masz: 0');
      await expect(row).toContainText('Nic do sprzedania');
      await expect(row.getByRole('button')).toHaveCount(0);
    }

    const grain = market.getByRole('listitem').filter({ hasText: 'Zboże' });
    await grain.getByRole('button', { name: 'Max' }).click();
    await expect(grain.getByRole('slider')).toHaveValue('5');
    const sell = grain.getByRole('button', { name: /^Sprzedaj za \d+: Zboże$/ });
    const total = await totalOf(sell.getAttribute('aria-label'));
    // Pięć sztuk po co najmniej 15 monet.
    expect(total).toBeGreaterThanOrEqual(75);
    await sell.click();

    await expect(market.getByRole('status')).toHaveText(
      new RegExp(`^Sprzedano 5 × Zboże za ${total} (monety|monet)\\.$`),
      SLOW,
    );
    await expect(coins(page, 'Monety')).toHaveText(String(total));
    await expect(grain).toContainText('Masz: 0');
    await expect(grain).toContainText('Nic do sprzedania');
    expect(await readFarm(page, offset)).toMatchObject({
      revision: 1,
      state: { coins: total, inventory: { seeds: NONE, products: NONE } },
    });

    await page.keyboard.press('Escape');
    await expect(market).toHaveCount(0);
    await expect(open).toBeFocused();
    await page.getByRole('button', { name: 'Sklep', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Sklep z nasionami' })
      .getByRole('button', { name: 'Kup: Zboże' })
      .click();
    await expect(coins(page, 'Monety')).toHaveText(String(total - 15));
    await expect.poll(async () => (await readFarm(page, offset)).revision, SLOW).toBe(2);
    expect((await readFarm(page, offset)).state).toMatchObject({
      coins: total - 15,
      inventory: { seeds: { ...NONE, grain: 1 }, products: NONE },
    });
  });

  test('cena zmienia się przy otwartym oknie: gracz widzi prawdziwą zapłatę i nową cenę', async ({
    page,
  }) => {
    await registerWithFarm(page, {
      coins: 0,
      inventory: { seeds: NONE, products: { grain: 3, potato: 3, carrot: 3, tomato: 3 } },
    });
    const { offset, cropId, oldPrice, trend } = await findPriceChange(page);
    await page.setExtraHTTPHeaders(clockHeader(offset));
    await openGame(page);
    await page.getByRole('button', { name: 'Rynek', exact: true }).click();
    const market = page.getByRole('dialog', { name: 'Rynek' });
    const row = market.getByRole('listitem').filter({ hasText: NAMES.pl[cropId] });
    await expect(row).toContainText(`Cena: ${oldPrice}`);
    await row.getByRole('button', { name: 'Max' }).click();
    const sell = row.getByRole('button', { name: /^Sprzedaj za \d+: / });
    const expected = await totalOf(sell.getAttribute('aria-label'));

    // Tylko zegar serwera: strona nadal pokazuje cenę z poprzedniej godziny.
    const later = offset + HOUR;
    await page.setExtraHTTPHeaders(clockHeader(later));
    await sell.click();

    const status = market.getByRole('status');
    await expect(status).toContainText('Cena zmieniła się przed sprzedażą', SLOW);
    const { state } = await readFarm(page, later);
    const { price } = (await readPrices(page, later))[cropId];
    expect(state.inventory.products[cropId]).toBe(0);
    expect(Math.sign(state.coins - expected)).toBe(trend === 'up' ? 1 : -1);
    await expect(status).toHaveText(
      new RegExp(
        `^Cena zmieniła się przed sprzedażą: ${state.coins} (monety|monet) zamiast ${expected}\\. Cena teraz: ${price}\\.$`,
      ),
    );
    await expect(row).toContainText(`Cena: ${price}`);
    await expect(row.getByLabel(TRENDS.pl[trend])).toBeVisible();
    await expect(coins(page, 'Monety')).toHaveText(String(state.coins));
  });
});

test.describe('en', () => {
  test.use({ locale: 'en-US' });

  test('o pełnej godzinie okno pobiera nowe ceny, a sprzedaż działa samą klawiaturą', async ({
    page,
  }) => {
    await registerWithFarm(
      page,
      {
        coins: 0,
        inventory: { seeds: NONE, products: { grain: 5, potato: 5, carrot: 5, tomato: 5 } },
      },
      'en',
    );
    const { offset, cropId, oldPrice, newPrice, trend } = await findPriceChange(page);
    await page.clock.install();
    await page.setExtraHTTPHeaders(clockHeader(offset));
    await openGame(page, 'Winter map of the settlement');
    await page.getByRole('button', { name: 'Market', exact: true }).press('Enter');
    const market = page.getByRole('dialog', { name: 'Market' });
    const name = NAMES.en[cropId];
    const row = market.getByRole('listitem').filter({ hasText: name });
    await expect(row).toContainText(`Price: ${oldPrice}`);

    // Zegary serwera i strony przechodzą razem przez pełną godzinę.
    const later = offset + 55 * MINUTE;
    await page.setExtraHTTPHeaders(clockHeader(later));
    await page.clock.fastForward(55 * MINUTE);
    await expect(row).toContainText(`Price: ${newPrice}`, SLOW);
    await expect(row.getByLabel(TRENDS.en[trend])).toBeVisible();
    await expect(market.getByText(/^New prices in (60:00|5\d:\d\d)$/)).toBeVisible();

    const slider = row.getByRole('slider');
    await slider.press('End');
    await expect(slider).toHaveValue('5');
    await slider.press('ArrowLeft');
    await expect(slider).toHaveValue('4');
    const sell = row.getByRole('button', { name: /^Sell for \d+: / });
    const total = await totalOf(sell.getAttribute('aria-label'));
    await sell.press('Enter');

    await expect(market.getByRole('status')).toHaveText(
      `Sold 4 × ${name} for ${total} coins.`,
      SLOW,
    );
    await expect(row).toContainText('You have: 1');
    const { state } = await readFarm(page, later);
    expect(state.coins).toBe(total);
    expect(state.inventory.products[cropId]).toBe(1);
    await expect(coins(page, 'Coins')).toHaveText(String(total));
  });
});
