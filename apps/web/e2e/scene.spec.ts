import { expect, type Page, test } from '@playwright/test';
import type {} from '../src/game/scene/test-hook';
import { registerPlayer } from './player';

// Niskie okno: programowy WebGL rysuje je wyraźnie szybciej.
const height = 480;
const VIEW = { width: 1280, height };
// Bez przełącznika języka u góry: jego napisy udawałyby narysowaną scenę.
const SCENE_AREA = { x: 0, y: 60, width: 1280, height: height - 60 };

// Programowy WebGL w CI rysuje wolno, więc limity są hojne, a czekanie zawsze na warunek.
const SLOW = { timeout: 60_000 };
test.describe.configure({ timeout: 180_000 });

// Płatki i kamera stoją w miejscu, więc obraz zmienia tylko gracz.
test.use({ contextOptions: { reducedMotion: 'reduce' }, locale: 'pl-PL', viewport: VIEW });

const errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors.length = 0;
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  // Strony gry wymagają sesji.
  await registerPlayer(page.request);
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const canvasOf = (page: Page) => page.locator('canvas');
const snapshot = (page: Page) => page.screenshot({ clip: SCENE_AREA });

/** Liczba wyraźnie różnych kolorów i część pikseli innych niż na poprzednim obrazie. */
async function analyse(page: Page, image: Buffer, previous: Buffer = image) {
  return page.evaluate(
    async (sources) => {
      const [current, before] = await Promise.all(
        sources.map(async (source) => {
          const bytes = Uint8Array.from(atob(source), (char) => char.charCodeAt(0));
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
          if (!context) throw new Error('Brak kontekstu 2D');
          context.drawImage(bitmap, 0, 0);
          return context.getImageData(0, 0, bitmap.width, bitmap.height).data;
        }),
      );
      if (!current || !before) throw new Error('Brak obrazu');
      const colors = new Set<number>();
      let changed = 0;
      for (let i = 0; i < current.length; i += 4) {
        const [r = 0, g = 0, b = 0] = [current[i], current[i + 1], current[i + 2]];
        colors.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
        const difference =
          Math.abs(r - (before[i] ?? 0)) +
          Math.abs(g - (before[i + 1] ?? 0)) +
          Math.abs(b - (before[i + 2] ?? 0));
        if (difference > 12) changed++;
      }
      return { colors: colors.size, changed: changed / (current.length / 4) };
    },
    [image.toString('base64'), previous.toString('base64')],
  );
}

/** Czeka, aż scena coś narysuje: samo tło strony ma jeden kolor. */
async function expectRendered(page: Page) {
  const canvas = canvasOf(page);
  await expect(canvas).toBeVisible(SLOW);
  await expect
    .poll(async () => (await analyse(page, await snapshot(page))).colors, SLOW)
    .toBeGreaterThan(12);
  return canvas;
}

async function openGame(page: Page) {
  await page.goto('/game');
  await expectRendered(page);
}

/** Obraz, który się już nie zmienia. */
async function settledImage(page: Page) {
  let image = await snapshot(page);
  await expect
    .poll(async () => {
      const previous = image;
      image = await snapshot(page);
      return (await analyse(page, image, previous)).changed;
    }, SLOW)
    .toBe(0);
  return image;
}

async function expectChanged(page: Page, before: Buffer) {
  await expect
    .poll(async () => (await analyse(page, await snapshot(page), before)).changed, SLOW)
    .toBeGreaterThan(0.02);
}

async function drag(page: Page, button: 'left' | 'right', dx: number, dy: number) {
  await page.mouse.move(640, 240);
  await page.mouse.down({ button });
  await page.mouse.move(640 + dx, 240 + dy, { steps: 5 });
  await page.mouse.up({ button });
}

test('ze strony startowej wchodzi się do sceny, a wyjście ją sprząta', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Wejdź do gry' }).first().click();
  await expect(page).toHaveURL('/game');

  const canvas = await expectRendered(page);
  const context = await canvas.evaluateHandle((element) =>
    (element as HTMLCanvasElement).getContext('webgl2'),
  );
  expect(await context.evaluate((gl) => gl !== null && !gl.isContextLost())).toBe(true);

  await page.goBack();

  await expect(page).toHaveURL('/');
  await expect(page.getByRole('link', { name: 'Wejdź do gry' }).first()).toBeVisible();
  await expect(canvas).toHaveCount(0);
  // Przeglądarka ma mało kontekstów WebGL, więc scena musi oddać swój.
  await expect.poll(() => context.evaluate((gl) => gl?.isContextLost()), SLOW).toBe(true);

  await page.goForward();
  await expectRendered(page);
});

test('serwer nie renderuje sceny', async ({ request }) => {
  await registerPlayer(request);
  const response = await request.get('/game');
  expect(response.status()).toBe(200);
  expect(await response.text()).not.toContain('<canvas');
});

test('scena istnieje dopiero od 1280 px', async ({ page }) => {
  await page.setViewportSize({ width: 1279, height });
  await page.goto('/game');
  await expect(page.getByTestId('min-width-notice')).toBeVisible();
  await expect(canvasOf(page)).toHaveCount(0);

  await page.setViewportSize(VIEW);
  await expectRendered(page);

  await page.setViewportSize({ width: 1279, height });
  await expect(canvasOf(page)).toHaveCount(0);

  await page.setViewportSize(VIEW);
  await expectRendered(page);
});

const moves = [
  { name: 'lewy przycisk przesuwa', act: (page: Page) => drag(page, 'left', 200, 80) },
  {
    name: 'kółko przybliża',
    act: async (page: Page) => {
      await page.mouse.move(640, 240);
      await page.mouse.wheel(0, -600);
    },
  },
];

for (const { name, act } of moves) {
  test(`kamera: ${name}`, async ({ page }) => {
    await openGame(page);
    const before = await settledImage(page);

    await act(page);

    await expectChanged(page, before);
  });
}

test('kamera: prawy przycisk nie obraca', async ({ page }) => {
  await openGame(page);
  const before = await settledImage(page);
  const view = () => page.evaluate(() => window.__farmTest?.view());
  const start = await view();
  expect(start).toBeDefined();

  await drag(page, 'right', 200, -80);
  // Kamera miałaby dwie klatki, żeby się ruszyć.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

  expect(await view()).toEqual(start);
  // Podświetlenie pola pod kursorem to najwyżej drobna różnica, obrót zmieniłby cały obraz.
  const after = await settledImage(page);
  expect((await analyse(page, after, before)).changed).toBeLessThan(0.02);
});

test('kamera: gładzik przybliża po trochu, a szczypanie nie powiększa strony', async ({ page }) => {
  await openGame(page);
  const distance = () => page.evaluate(() => window.__farmTest?.view().distance ?? 0);
  /** Zwraca, ile zdarzeń przeglądarka mogłaby jeszcze użyć do przewinięcia albo zoomu strony. */
  const scroll = (selector: string, deltaY: number, count: number, ctrlKey = false) =>
    page
      .locator(selector)
      .first()
      .evaluate(
        (element, { count, ...init }) => {
          let unhandled = 0;
          for (let i = 0; i < count; i++) {
            const event = new WheelEvent('wheel', { ...init, bubbles: true, cancelable: true });
            if (element.dispatchEvent(event)) unhandled += 1;
          }
          return unhandled;
        },
        { deltaY, ctrlKey, count },
      );
  const start = await distance();
  expect(start).toBeCloseTo(27);

  // 18 małych zdarzeń to razem pół ząbka kółka, czyli ok. 6%.
  expect(await scroll('canvas', 3, 18)).toBe(0);
  expect(await distance()).toBeCloseTo(start * 0.9 ** -0.54);
  expect(await scroll('canvas', -3, 18)).toBe(0);
  expect(await distance()).toBeCloseTo(start);

  expect(await scroll('canvas', -5, 4, true)).toBe(0);
  const pinched = await distance();
  expect(pinched).toBeCloseTo(start * Math.exp(-0.2));

  expect(await scroll('.ui-counter', -5, 4, true)).toBe(0);
  expect(await distance()).toBe(pinched);
});

test.describe('bez ograniczania animacji', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('śnieg pada sam', async ({ page }) => {
    await openGame(page);
    const before = await snapshot(page);
    await expect
      .poll(async () => (await analyse(page, await snapshot(page), before)).changed, SLOW)
      .toBeGreaterThan(0.001);
  });
});

test('ikona strony jest podpięta i istnieje', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="icon"]').first().getAttribute('href');
  expect(href).toBeTruthy();

  const response = await request.get(href ?? '');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('image/svg+xml');
});
