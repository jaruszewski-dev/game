import { expect, test } from '@playwright/test';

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
