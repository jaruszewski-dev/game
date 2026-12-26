import { expect, type Page, test } from '@playwright/test';

// Programowy WebGL w CI rysuje wolno, więc limity są hojne.
const SLOW = { timeout: 60_000 };
test.describe.configure({ timeout: 240_000 });
test.use({
  contextOptions: { reducedMotion: 'reduce' },
  locale: 'pl-PL',
  viewport: { width: 1280, height: 480 },
});

const SETS = [
  {
    link: 'Roślinność',
    names: ['Wysoka trawa', 'Krzaki', 'Uschnięte drzewo', 'Małe drzewo', 'Duże drzewo'],
    // Podpis egzemplarza i liczba rzędów, w których występuje.
    captions: { 1: 5, 2: 5, 3: 5, 4: 5 },
  },
  {
    link: 'Uprawy',
    names: ['Grządka', 'Zboże', 'Ziemniaki', 'Marchew', 'Pomidory'],
    captions: {
      1: 1,
      2: 1,
      3: 1,
      'Zasiane 1': 4,
      'Zasiane 2': 4,
      'Rośnie 1': 4,
      'Rośnie 2': 4,
      'Gotowe 1': 4,
      'Gotowe 2': 4,
    },
  },
  {
    link: 'Osada',
    names: ['Chata', 'Płot', 'Drewno na opał', 'Studnia'],
    captions: { 1: 4, 2: 3, 3: 1 },
  },
  {
    link: 'Gospodarstwo',
    names: ['Domek gracza', 'Pickup'],
    captions: { 1: 2 },
  },
];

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
  for (const { link, names, captions } of SETS) {
    await page.getByRole('link', { name: link }).click();
    await expect(page.getByRole('link', { name: link })).toHaveAttribute('aria-current', 'page');
    for (const name of names) {
      await expect(page.getByText(name, { exact: true })).toBeVisible(SLOW);
    }
    for (const [caption, count] of Object.entries(captions)) {
      await expect(page.getByText(caption, { exact: true })).toHaveCount(count);
    }
    await expect.poll(() => sceneBytes(page), SLOW).toBeGreaterThan(50_000);
  }

  // Prawy przycisk obraca kamerę, inaczej niż w grze: linia między podpisami zmienia nachylenie.
  const slope = async () => {
    const [house, pickup] = await Promise.all(
      ['Domek gracza', 'Pickup'].map((name) => page.getByText(name, { exact: true }).boundingBox()),
    );
    if (!house || !pickup) throw new Error('Brak podpisów modeli');
    const middle = (box: typeof house) => [box.x + box.width / 2, box.y + box.height / 2] as const;
    const [[x1, y1], [x2, y2]] = [middle(house), middle(pickup)];
    return (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  };
  const before = await slope();
  await page.mouse.move(640, 300);
  await page.mouse.down({ button: 'right' });
  await page.mouse.move(720, 300, { steps: 4 });
  await page.mouse.up({ button: 'right' });
  await expect.poll(async () => Math.abs((await slope()) - before), SLOW).toBeGreaterThan(10);

  await page.setViewportSize({ width: 1279, height: 480 });
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(page.getByTestId('min-width-notice')).toBeVisible();

  expect(errors).toEqual([]);
});
