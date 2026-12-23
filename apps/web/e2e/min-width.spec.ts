import { expect, type Page, test } from '@playwright/test';

const height = 720;

async function expectNotice(page: Page) {
  await expect(page.getByTestId('min-width-notice')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Osada', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Polski' })).toBeHidden();
}

async function expectGame(page: Page) {
  await expect(page.getByTestId('min-width-notice')).toBeHidden();
  await expect(page.getByRole('heading', { name: 'Osada', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Polski' })).toBeVisible();
}

test('próg 1280 px działa w obie strony bez przeładowania', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.setViewportSize({ width: 1279, height });
  await page.goto('/');
  await expectNotice(page);

  // Znacznik w window znika przy każdym przeładowaniu dokumentu.
  await page.evaluate(() => {
    Object.assign(window, { sameDocument: true });
  });

  await page.setViewportSize({ width: 1280, height });
  await expectGame(page);

  await page.setViewportSize({ width: 1279, height });
  await expectNotice(page);

  expect(await page.evaluate(() => 'sameDocument' in window)).toBe(true);
  expect(errors).toEqual([]);
});

const notices = [
  {
    browserLocale: 'pl-PL',
    title: 'Okno jest za wąskie',
    description:
      'Gra wymaga okna o szerokości co najmniej 1280 px. Poszerz okno lub zmniejsz powiększenie strony.',
  },
  {
    browserLocale: 'en-US',
    title: 'Window is too narrow',
    description: 'The game needs a window at least 1280 px wide. Widen the window or zoom out.',
  },
];

for (const { browserLocale, title, description } of notices) {
  test.describe(`komunikat w ${browserLocale}`, () => {
    test.use({ locale: browserLocale, viewport: { width: 1279, height } });

    test('ma przetłumaczoną treść', async ({ page }) => {
      await page.goto('/');

      const notice = page.getByTestId('min-width-notice');
      await expect(notice.getByRole('heading', { level: 1, name: title })).toBeVisible();
      await expect(notice.getByText(description)).toBeVisible();
    });
  });
}
