import { expect, type Page, test } from '@playwright/test';

// Programowy WebGL w CI rysuje wolno, więc limity są hojne.
const SLOW = { timeout: 60_000 };
test.describe.configure({ timeout: 180_000 });
// Nieruchome pozy: obraz zmienia się tylko po przełączeniu opcji.
test.use({
  contextOptions: { reducedMotion: 'reduce' },
  locale: 'pl-PL',
  viewport: { width: 1280, height: 480 },
});

const picture = async (page: Page) =>
  (await page.screenshot({ clip: { x: 320, y: 60, width: 960, height: 420 } })).toString('base64');

/** Przy ograniczonych animacjach zmiana jest natychmiastowa, więc nowy obraz jest już końcowy. */
async function changedPicture(page: Page, previous: string): Promise<string> {
  let next = previous;
  await expect
    .poll(async () => {
      next = await picture(page);
      return next !== previous;
    }, SLOW)
    .toBe(true);
  return next;
}

test('podgląd postaci przełącza wygląd i animacje bez błędów', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/dev/character');
  await expect(page.getByRole('heading', { name: 'Podgląd postaci' })).toBeVisible();
  await expect(page.locator('canvas')).toBeVisible(SLOW);
  await expect.poll(async () => (await picture(page)).length, SLOW).toBeGreaterThan(100_000);
  // Scena jest gotowa, gdy dwa kolejne zrzuty są takie same.
  let last = '';
  await expect
    .poll(async () => {
      const previous = last;
      last = await picture(page);
      return last === previous;
    }, SLOW)
    .toBe(true);

  for (const name of ['Kok', 'Mężczyzna', 'Rąbanie', 'Wschód']) {
    await page.getByRole('radio', { name, exact: true }).check();
    last = await changedPicture(page, last);
  }
  await expect(page.getByRole('radio', { name: 'Warkocze' })).toHaveCount(0);

  await page.getByLabel('Kolor włosów i brwi').fill('#22cc88');
  await changedPicture(page, last);

  expect(errors).toEqual([]);
});
