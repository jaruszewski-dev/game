import { expect, type Page, test } from '@playwright/test';

// Programowy WebGL w CI rysuje wolno, więc limity są hojne.
const SLOW = { timeout: 60_000 };
test.describe.configure({ timeout: 180_000 });
test.use({
  contextOptions: { reducedMotion: 'reduce' },
  locale: 'pl-PL',
  viewport: { width: 1280, height: 480 },
});

const MODEL_NAMES = [
  'Wysoka trawa',
  'Krzaki',
  'Uschnięte drzewo',
  'Małe drzewo',
  'Duże drzewo',
] as const;
const VARIANTS = 4;

/** Rozmiar obrazu PNG rośnie z liczbą szczegółów: puste tło zajmuje ułamek narysowanej sceny. */
const sceneBytes = async (page: Page) =>
  (await page.screenshot({ clip: { x: 0, y: 100, width: 1280, height: 380 } })).length;

test('podgląd pokazuje każdy model i wariant bez błędów', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/dev/models');
  await expect(page.getByRole('heading', { name: 'Podgląd modeli' })).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible(SLOW);
  for (const name of MODEL_NAMES) {
    await expect(page.getByText(name, { exact: true })).toBeVisible(SLOW);
  }
  for (let variant = 1; variant <= VARIANTS; variant++) {
    await expect(page.getByText(String(variant), { exact: true })).toHaveCount(MODEL_NAMES.length);
  }
  await expect.poll(() => sceneBytes(page), SLOW).toBeGreaterThan(50_000);

  await page.setViewportSize({ width: 1279, height: 480 });
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.getByTestId('min-width-notice')).toBeVisible();

  expect(errors).toEqual([]);
});
