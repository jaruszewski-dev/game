import { expect, type Page, type Route, test } from '@playwright/test';
import { registerPlayer } from './player';

// Programowy WebGL w CI rysuje wolno, więc limity są hojne, a czekanie zawsze na warunek.
const SLOW = { timeout: 60_000 };
test.describe.configure({ timeout: 180_000 });
test.use({
  contextOptions: { reducedMotion: 'no-preference' },
  locale: 'pl-PL',
  viewport: { width: 1280, height: 480 },
});

const backdrop = (page: Page) => page.getByTestId('settlement-backdrop');
const canvasOf = (page: Page) => page.locator('canvas');
const still = (page: Page) => backdrop(page).locator('svg');
const email = (page: Page) => page.getByLabel('Adres e-mail', { exact: true });
const password = (page: Page) => page.getByLabel('Hasło', { exact: true });
const submit = (page: Page) => page.getByRole('button', { name: 'Zaloguj się', exact: true });

const errors: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
});

/**
 * W CI nie ma karty graficznej, a wtedy gra celowo zostaje przy obrazie. Udajemy kartę:
 * WebGL podaje jej nazwę, a klatki mają podany odstęp, niezależnie od szybkości maszyny.
 */
async function pretendGraphicsCard(page: Page, frameInterval = 80) {
  await page.addInitScript((interval) => {
    const UNMASKED_RENDERER = 0x9246;
    const getParameter = WebGL2RenderingContext.prototype.getParameter;
    WebGL2RenderingContext.prototype.getParameter = function (name) {
      return name === UNMASKED_RENDERER ? 'Karta testowa' : getParameter.call(this, name);
    };
    const request = window.requestAnimationFrame.bind(window);
    const start = performance.now();
    let frames = 0;
    let scheduled = -1;
    window.requestAnimationFrame = (callback) =>
      request((now) => {
        if (now !== scheduled) {
          scheduled = now;
          frames++;
        }
        callback(start + frames * interval);
      });
  }, frameInterval);
}

const expectLive = (page: Page) =>
  expect(backdrop(page)).toHaveAttribute('data-live', 'true', SLOW);

async function expectStill(page: Page) {
  await expect(still(page)).toBeVisible();
  await expect(canvasOf(page)).toHaveCount(0);
}

const runningAnimations = (page: Page) =>
  backdrop(page).evaluate(
    (element) =>
      element.getAnimations({ subtree: true }).filter(({ playState }) => playState === 'running')
        .length,
  );

/** Sam obraz, na którym nic się nie rusza, także śnieg. */
async function expectFrozen(page: Page) {
  await expect.poll(() => runningAnimations(page), SLOW).toBe(0);
  await expectStill(page);
  const area = { clip: { x: 0, y: 60, width: 340, height: 400 } };
  const before = await page.screenshot(area);
  await page.waitForTimeout(500);
  expect((await page.screenshot(area)).equals(before)).toBe(true);
}

/** Zatrzymuje pliki ze sceną (poznaje je po three.js), a resztę strony przepuszcza. */
async function interceptScene(page: Page, act: (route: Route) => Promise<void>) {
  await page.route('**/_next/static/chunks/**', async (route) => {
    const response = await route.fetch();
    if ((await response.text()).includes('THREE.WebGLRenderer')) await act(route);
    else await route.fulfill({ response });
  });
}

async function newPlayer(page: Page) {
  const player = await registerPlayer(page.request);
  await page.context().clearCookies();
  return player;
}

async function logIn(page: Page, player: { email: string; password: string }) {
  await email(page).fill(player.email);
  await password(page).fill(player.password);
  await submit(page).click();
  await expect(page).toHaveURL('/game', SLOW);
}

test('logowanie działa na tle żywej sceny', async ({ page }) => {
  await pretendGraphicsCard(page);
  const player = await newPlayer(page);
  await page.goto('/login');
  await expectLive(page);
  await expect(still(page)).toBeHidden(SLOW);

  // Scena się rusza: dwa zrzuty nad oknem formularza są różne.
  const sky = { clip: { x: 0, y: 60, width: 340, height: 400 } };
  const before = await page.screenshot(sky);
  await expect.poll(async () => (await page.screenshot(sky)).equals(before), SLOW).toBe(false);

  await logIn(page, player);
  expect(errors).toEqual([]);
});

test('scena trwa między logowaniem a rejestracją i oddaje kontekst po wyjściu', async ({
  page,
}) => {
  await pretendGraphicsCard(page);
  await page.goto('/login');
  await expectLive(page);
  const context = await canvasOf(page).evaluateHandle((canvas) => {
    canvas.setAttribute('data-first', '');
    return (canvas as HTMLCanvasElement).getContext('webgl2');
  });

  await page.getByRole('link', { name: 'Załóż konto' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Nowe konto' })).toBeVisible(SLOW);
  await expect(page.locator('canvas[data-first]')).toHaveCount(1);
  expect(await context.evaluate((gl) => gl?.isContextLost())).toBe(false);

  // Poniżej progu szerokości nie ma formularza, więc i sceny.
  await page.setViewportSize({ width: 1279, height: 480 });
  await expect(canvasOf(page)).toHaveCount(0);
  await expect.poll(() => context.evaluate((gl) => gl?.isContextLost()), SLOW).toBe(true);
  expect(errors).toEqual([]);
});

test('formularz działa, zanim scena się wczyta', async ({ page }) => {
  await pretendGraphicsCard(page);
  const held: Route[] = [];
  let released = false;
  await interceptScene(page, async (route) => {
    if (released) await route.continue();
    else held.push(route);
  });
  await page.goto('/login');
  await expect.poll(() => held.length, SLOW).toBeGreaterThan(0);
  await expectStill(page);
  // Dopóki scena może jeszcze przyjść, śnieg na obrazie pada.
  expect(await runningAnimations(page)).toBeGreaterThan(0);

  await email(page).fill('nikt@example.com');
  await password(page).fill('zupelnie-inne-haslo');
  await submit(page).click();
  const alert = page.getByRole('main').getByRole('alert');
  await expect(alert).toBeVisible();
  await expectStill(page);

  // Wczytana scena nie rusza ani okna, ani tego, co gracz już wpisał.
  const heading = page.getByRole('heading', { level: 1 });
  const place = await heading.boundingBox();
  released = true;
  for (const route of held) await route.continue();
  await expectLive(page);
  expect(await heading.boundingBox()).toEqual(place);
  await expect(alert).toBeVisible();
  await expect(email(page)).toHaveValue('nikt@example.com');
});

test('gdy scena się nie wczyta, zostaje obraz i logowanie działa', async ({ page }) => {
  await pretendGraphicsCard(page);
  let blocked = 0;
  await interceptScene(page, async (route) => {
    blocked++;
    await route.abort();
  });
  const player = await newPlayer(page);
  await page.goto('/login');
  await expect.poll(() => blocked, SLOW).toBeGreaterThan(0);
  await page.waitForLoadState('networkidle');
  await expectFrozen(page);
  // Przeglądarka sama zgłasza przerwane pobieranie; innych błędów nie ma.
  expect(errors.filter((text) => !text.includes('net::ERR_FAILED'))).toEqual([]);

  await page.unrouteAll();
  await logIn(page, player);
});

for (const { name, prepare } of [
  {
    name: 'bez WebGL',
    prepare: () => {
      HTMLCanvasElement.prototype.getContext = () => null;
    },
  },
  {
    name: 'gdy rysowałby procesor',
    prepare: () => {
      WebGL2RenderingContext.prototype.getParameter = () => 'ANGLE (Google, SwiftShader driver)';
    },
  },
]) {
  test(`${name} zostaje obraz, a three.js się nie pobiera`, async ({ page }) => {
    await page.addInitScript(prepare);
    let downloads = 0;
    await interceptScene(page, async (route) => {
      downloads++;
      await route.continue();
    });
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await expectFrozen(page);
    expect(downloads).toBe(0);
    expect(errors).toEqual([]);
  });
}

test('za wolny komputer wraca do obrazu', async ({ page }) => {
  await pretendGraphicsCard(page, 200);
  await page.goto('/login');
  await expectLive(page);
  await expect(canvasOf(page)).toHaveCount(0, SLOW);
  await expectFrozen(page);
  expect(errors).toEqual([]);
});

test('zmiana ustawienia animacji w systemie działa od razu', async ({ page }) => {
  await pretendGraphicsCard(page);
  await page.goto('/login');
  await expectLive(page);
  await email(page).fill('nikt@example.com');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(canvasOf(page)).toHaveCount(0, SLOW);
  await expectFrozen(page);

  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expectLive(page);
  await expect(email(page)).toHaveValue('nikt@example.com');
  expect(errors).toEqual([]);
});

test.describe('ograniczone animacje', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('widać nieruchomy obraz i da się zalogować', async ({ page }) => {
    await pretendGraphicsCard(page);
    let downloads = 0;
    await interceptScene(page, async (route) => {
      downloads++;
      await route.continue();
    });
    const player = await newPlayer(page);
    await page.goto('/login');
    await page.waitForLoadState('networkidle');
    await expectStill(page);
    expect(downloads).toBe(0);
    const before = await page.screenshot();
    expect((await page.screenshot()).equals(before)).toBe(true);

    await page.unrouteAll();
    await logIn(page, player);
    expect(errors).toEqual([]);
  });
});
