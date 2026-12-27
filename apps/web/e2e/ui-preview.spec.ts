import { expect, type Page, test } from '@playwright/test';

test.use({ locale: 'pl-PL' });

const errors: string[] = [];
const externalRequests: string[] = [];

test.beforeEach(async ({ page, baseURL }) => {
  errors.length = 0;
  externalRequests.length = 0;
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(baseURL ?? '') && !url.startsWith('data:')) externalRequests.push(url);
  });
  await page.goto('/dev/ui');
});

test.afterEach(() => {
  expect(errors).toEqual([]);
  expect(externalRequests).toEqual([]);
});

const live = (page: Page) => page.getByRole('region', { name: 'W użyciu' });

test('podgląd pokazuje wszystkie komponenty', async ({ page }) => {
  await expect(
    page.getByRole('heading', { level: 1, name: 'Komponenty interfejsu' }),
  ).toBeVisible();
  for (const name of [
    'Przycisk',
    'Pole tekstowe',
    'Lista wyboru',
    'Okno',
    'Pasek postępu',
    'Licznik',
    'Ikona',
    'Komunikat błędu',
    'Pasek strony',
    'Nazwa gry z linkiem',
    'Kursory',
  ]) {
    await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeVisible();
  }
});

test('czcionki z polskimi znakami są serwowane lokalnie', async ({ page }) => {
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts]
      .filter(({ status }) => status === 'loaded')
      .map(
        ({ family, unicodeRange }) => `${family.replaceAll('"', '')} ${unicodeRange.slice(0, 6)}`,
      )
      .sort();
  });
  expect(loaded).toEqual([
    'Golos Text U+0-FF',
    'Golos Text U+100-',
    'Russo One U+0-FF',
    'Russo One U+100-',
  ]);
});

test('formularz obsługuje się samą klawiaturą z widocznym fokusem', async ({ page }) => {
  const email = live(page).getByRole('textbox', { name: 'Adres e-mail' });
  const password = live(page).getByLabel('Hasło');
  const submit = live(page).getByRole('button', { name: 'Zagraj' });

  await email.focus();
  await page.keyboard.type('osada');
  await page.keyboard.press('Tab');
  await expect(password).toBeFocused();
  await expect(password).toHaveCSS('outline-style', 'solid');
  await page.keyboard.press('Tab');
  await expect(submit).toBeFocused();
  await expect(submit).toHaveCSS('outline-style', 'solid');

  await page.keyboard.press('Enter');
  await expect(live(page).getByText('W adresie brakuje znaku @.')).toBeVisible();
  await expect(email).toHaveAttribute('aria-invalid', 'true');
});

test('lista wyboru działa z klawiatury', async ({ page }) => {
  const select = live(page).getByRole('combobox', { name: 'Uprawa' });
  await select.focus();
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(select).toHaveValue('potatoes');
  await expect(select).toBeFocused();
});

test('okno zamyka się i otwiera z klawiatury', async ({ page }) => {
  const shop = live(page).getByRole('region', { name: 'Sklep z nasionami' });
  await shop.getByRole('button', { name: 'Zamknij' }).press('Enter');
  await expect(shop).toBeHidden();
  await live(page).getByRole('button', { name: 'Sklep z nasionami' }).press('Enter');
  await expect(shop).toBeVisible();
});

const animationCount = (page: Page) => page.evaluate(() => document.getAnimations().length);

test('animacje działają domyślnie', async ({ page }) => {
  expect(await animationCount(page)).toBeGreaterThan(0);
});

test.describe('ograniczone animacje', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('nic się nie rusza', async ({ page }) => {
    expect(await animationCount(page)).toBe(0);
  });
});
