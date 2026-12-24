import { expect, test } from '@playwright/test';

// Playwright domyślnie chowa paski przewijania, a gracz je ma i zabierają szerokość.
test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } });

test('strona startowa działa w oknie 1280x720', async ({ page }) => {
  const response = await page.goto('/');

  expect(response?.status()).toBe(200);
  await expect(page.getByRole('heading', { level: 1, name: 'Osada', exact: true })).toBeVisible();

  const viewport = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  expect(viewport).toEqual({ width: 1280, height: 720 });
});

test('strona nie przewija się w poziomie', async ({ page }) => {
  await page.goto('/');
  const { content, visible, window } = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    visible: document.documentElement.clientWidth,
    window: innerWidth,
  }));
  expect(visible).toBeLessThan(window);
  expect(content).toBeLessThanOrEqual(visible);
});
