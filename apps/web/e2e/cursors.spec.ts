import { expect, type Locator, type Page, test } from '@playwright/test';
import { clickTile, EMPTY, openGame, registerWithFarm, SLOW } from './sparse-farm';

// Kursory według „Kursory” z docs/specs/05-art-audio.md: obrazek, punkt trafienia i zapas.
const ARROW = /cursor-arrow.*\.svg"\) 3 2, default$/;
const FINGER = /cursor-finger.*\.svg"\) 14 3, pointer$/;
const CLOSED = /cursor-mitten-closed.*\.svg"\) 17 15, grabbing$/;

const VIEW = { width: 1280, height: 480 };
const CENTER = { x: VIEW.width / 2, y: VIEW.height / 2 };
const AWAY = { x: CENTER.x + 80, y: CENTER.y + 40 };

test.describe.configure({ timeout: 180_000 });
test.use({ locale: 'pl-PL', viewport: VIEW });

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

const expectCursor = (locator: Locator, cursor: string | RegExp) =>
  expect(locator).toHaveCSS('cursor', cursor);

/** Kursor elementu, który jest teraz na wierzchu w podanym miejscu. */
const cursorAt = (page: Page, point: { x: number; y: number }) =>
  page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return element && getComputedStyle(element).cursor;
  }, point);

/** Zapisuje kolejne klatki łapki; `null` to jej brak. */
async function recordFrames(page: Page) {
  const frames = await page.evaluateHandle(() => {
    const seen: (string | null)[] = [];
    const root = document.documentElement;
    new MutationObserver(() => seen.push(root.dataset.mapCursor ?? null)).observe(root, {
      attributeFilter: ['data-map-cursor'],
    });
    return seen;
  });
  return () => frames.jsonValue();
}

/** Naciska mapę i przesuwa ją za próg, bez puszczania. */
async function startDrag(page: Page) {
  await page.mouse.move(CENTER.x, CENTER.y);
  await page.mouse.down();
  await page.mouse.move(AWAY.x, AWAY.y, { steps: 3 });
}

async function openMap(page: Page) {
  await registerWithFarm(page);
  await openGame(page);
  await expect.poll(() => page.evaluate(() => window.__farmTest !== undefined), SLOW).toBe(true);
}

test('strona startowa: strzałka, palec na linku i lupa w galerii', async ({ page }) => {
  await page.goto('/');
  await expectCursor(page.locator('body'), ARROW);
  await expectCursor(page.getByRole('heading', { level: 1 }), ARROW);
  await expectCursor(page.getByRole('link', { name: 'Załóż konto' }).first(), FINGER);
  await expectCursor(page.locator('.ui-image-frame-button').first(), 'zoom-in');
});

test('logowanie: palec na przycisku, systemowy kursor w polu tekstowym', async ({ page }) => {
  await page.goto('/login');
  await expectCursor(page.getByRole('main'), ARROW);
  await expectCursor(page.getByRole('textbox', { name: 'Adres e-mail' }), 'text');
  await expectCursor(page.getByText('Adres e-mail', { exact: true }), ARROW);
  await expectCursor(page.locator('button[type="submit"]').last(), FINGER);
});

test('komponenty: lista, suwak, nieaktywne elementy i koło kolorów', async ({ page }) => {
  await page.goto('/dev/ui');
  await expectCursor(page.locator('select:enabled').first(), FINGER);
  await expectCursor(page.locator('input[type="range"]:enabled').first(), FINGER);
  await expectCursor(page.locator('.ui-color-wheel-surface').first(), 'crosshair');
  for (const element of ['.ui-button', 'select', 'input[type="range"]', 'input.ui-control']) {
    await expectCursor(page.locator(`${element}:disabled`).first(), 'not-allowed');
  }
});

test('mapa: łapki są wczytane, zanim ktoś ją przesunie', async ({ page }) => {
  // Zbiór, bo przeglądarka może odczytać ten sam obrazek jeszcze raz z pamięci podręcznej.
  const loaded = new Set<string>();
  page.on('response', (response) => {
    const name = /cursor-(mitten-[a-z]+)/.exec(response.url())?.[1];
    if (name && response.ok()) loaded.add(name);
  });
  await openMap(page);
  await expect
    .poll(() => [...loaded].toSorted(), SLOW)
    .toEqual(['mitten-closed', 'mitten-half', 'mitten-open']);
});

test('mapa: łapka zaciska się przy przesuwaniu, a po puszczeniu otwiera', async ({ page }) => {
  await openMap(page);
  const canvas = page.locator('canvas');
  const frames = await recordFrames(page);
  await expectCursor(canvas, ARROW);

  await startDrag(page);
  await expectCursor(canvas, CLOSED);
  expect(await frames()).toEqual(['open', 'half', 'closed']);

  // Nad HUD łapka zostaje, bo mapa dalej idzie za kursorem.
  const box = await page.locator('.ui-toggle-option').first().boundingBox();
  if (!box) throw new Error('Brak przełącznika na HUD');
  const overButton = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(overButton.x, overButton.y);
  expect(await cursorAt(page, overButton)).toMatch(CLOSED);

  await page.mouse.up();
  await expectCursor(canvas, ARROW);
  expect(await cursorAt(page, overButton)).toMatch(FINGER);
  expect(await frames()).toEqual(['open', 'half', 'closed', 'half', 'open', null]);
});

test('mapa: kliknięcie pola nie pokazuje łapki', async ({ page }) => {
  await openMap(page);
  const frames = await recordFrames(page);
  await clickTile(page, EMPTY);
  await expect
    .poll(() => page.evaluate(() => window.__farmTest?.selectedTile()), SLOW)
    .toEqual(EMPTY);
  expect(await frames()).toEqual([]);
});

test('mapa: puszczenie za krawędzią strony nie zostawia łapki', async ({ page }) => {
  await openMap(page);
  const canvas = page.locator('canvas');
  await startDrag(page);
  await expectCursor(canvas, CLOSED);
  await page.mouse.move(-40, CENTER.y);
  await expectCursor(canvas, CLOSED);
  await page.mouse.up();
  await expectCursor(canvas, ARROW);
});

test('okno gry: strzałka, a na jego przycisku palec', async ({ page }) => {
  // Przy niższym oknie przyciski okien nie mieszczą się na ekranie.
  await page.setViewportSize({ width: 1280, height: 720 });
  await openMap(page);
  await page.getByRole('button', { name: 'Sklep', exact: true }).click();
  const shop = page.getByRole('dialog', { name: 'Sklep z nasionami' });
  await expectCursor(shop, ARROW);
  await expectCursor(shop.getByRole('heading').first(), ARROW);
  await expectCursor(shop.getByRole('button', { name: 'Kup: Zboże' }), FINGER);
});

for (const { name, type } of [
  { name: 'przerwane przesuwanie', type: 'pointercancel' },
  { name: 'puszczenie, które umknęło stronie', type: 'pointermove' },
]) {
  test(`mapa: ${name} nie zostawia łapki`, async ({ page }) => {
    await openMap(page);
    const canvas = page.locator('canvas');
    // Numer wskaźnika myszy zależy od przeglądarki.
    const pointer = await page.evaluateHandle(() => {
      const last = { id: 0 };
      document.addEventListener('pointerdown', (event) => {
        last.id = event.pointerId;
      });
      return last;
    });
    await startDrag(page);
    await expectCursor(canvas, CLOSED);

    await pointer.evaluate(
      ({ id }, type) =>
        document.dispatchEvent(new PointerEvent(type, { pointerId: id, buttons: 0 })),
      type,
    );
    await expectCursor(canvas, ARROW);
    // Przycisk jest wciąż wciśnięty, ale to już nie jest przesuwanie.
    await page.mouse.move(CENTER.x, CENTER.y);
    await expectCursor(canvas, ARROW);
    await page.mouse.up();
  });
}

test.describe('ograniczone animacje', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('łapka jest od razu zaciśnięta i od razu znika', async ({ page }) => {
    await openMap(page);
    const canvas = page.locator('canvas');
    const frames = await recordFrames(page);
    await startDrag(page);
    await expectCursor(canvas, CLOSED);
    await page.mouse.up();
    await expectCursor(canvas, ARROW);
    expect(await frames()).toEqual(['closed', null]);
  });
});
