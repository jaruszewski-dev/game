import { expect, type Page, test } from '@playwright/test';
import { registerPlayer } from './player';

const SLOW = { timeout: 30_000 };
test.describe.configure({ timeout: 90_000 });
test.use({ locale: 'pl-PL' });

const PL = {
  locale: 'pl-PL',
  // Kolejność sekcji ze specki 06.
  headings: [
    'Osada',
    'Zima, która się zasiedziała',
    'Jak się gra',
    'Galeria',
    'Pytania i wymagania',
  ],
  tagline: 'Mróz trzyma, piec grzeje, ziemia czeka na gospodarza.',
  texts: [
    'Miała zostać do marca.',
    'ceny na rynku zmieniają się co godzinę.',
    'Nie, wystarczy konto.',
  ],
  register: 'Załóż konto',
  logIn: 'Zaloguj się',
};
const EN: typeof PL = {
  locale: 'en-US',
  headings: [
    'Osada',
    'The winter that overstayed',
    'How to play',
    'Gallery',
    'Questions and requirements',
  ],
  tagline: 'The frost holds, the stove is warm, the land awaits its keeper.',
  texts: [
    'It was supposed to leave in March.',
    'market prices change every hour.',
    'No, an account is all you need.',
  ],
  register: 'Create account',
  logIn: 'Log in',
};

const errors: string[] = [];
const films: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  films.length = 0;
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (request.url().includes('.mp4')) films.push(request.url());
  });
});
test.afterEach(() => expect(errors).toEqual([]));

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const video = (page: Page) => page.locator('video');
const pause = (page: Page) => button(page, 'Zatrzymaj film');
const play = (page: Page) => button(page, 'Odtwórz film');
const filmTime = (page: Page) => video(page).evaluate((film: HTMLVideoElement) => film.currentTime);

async function expectPlaying(page: Page) {
  await expect(video(page)).toHaveJSProperty('paused', false, SLOW);
  const start = await filmTime(page);
  await expect.poll(() => filmTime(page), SLOW).not.toBe(start);
}

/** Film stoi i nie rusza po chwili. */
async function expectStopped(page: Page) {
  await expect(video(page)).toHaveJSProperty('paused', true, SLOW);
  const start = await filmTime(page);
  await page.waitForTimeout(500);
  await expect(video(page)).toHaveJSProperty('paused', true);
  expect(await filmTime(page)).toBe(start);
}

async function scrollAway(page: Page) {
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  await expect(video(page)).not.toBeInViewport();
}

async function scrollBack(page: Page) {
  await page.evaluate(() => scrollTo(0, 0));
  await expect(video(page)).toBeInViewport();
}

for (const t of [PL, EN]) {
  test.describe(`język ${t.locale}`, () => {
    test.use({ locale: t.locale, contextOptions: { reducedMotion: 'reduce' } });

    test('sekcje, przyciski na górze i na dole, podgląd linku', async ({ page, request }) => {
      await page.goto('/');
      const register = link(page, t.register);
      const logIn = link(page, t.logIn);

      // Bez przewijania w oknie 1280x720.
      const title = page.getByRole('heading', { level: 1, name: t.headings[0], exact: true });
      for (const element of [title, register.first(), logIn.first()]) {
        await expect(element).toBeInViewport({ ratio: 1 });
      }
      await expect(video(page)).toBeInViewport();

      const headings = await page
        .getByRole('heading')
        .evaluateAll((all) => all.map((one) => ({ tag: one.tagName, text: one.textContent })));
      expect(headings.slice(0, 5).map(({ text }) => text)).toEqual(t.headings);
      expect(headings.map(({ tag }) => tag)).toEqual(['H1', ...headings.slice(1).map(() => 'H2')]);
      for (const text of [t.tagline, ...t.texts]) {
        await expect(page.getByRole('main')).toContainText(text);
      }
      expect(await page.locator('main img:not([alt]), main img[alt=""]').count()).toBe(0);

      await expect(page).toHaveTitle('Osada');
      const meta = (name: string) =>
        page.locator(`meta[name="${name}"], meta[property="${name}"]`).getAttribute('content');
      expect(await meta('description')).toBe(t.tagline);
      expect(await meta('og:title')).toBe('Osada');
      expect(await meta('og:description')).toBe(t.tagline);
      const preview = await request.get((await meta('og:image')) ?? '');
      expect(preview.status()).toBe(200);
      expect(preview.headers()['content-type']).toContain('image/');

      // Górne przyciski klika auth.spec.ts, tu dolne.
      await expect(register).toHaveCount(2);
      await expect(logIn).toHaveCount(2);
      const questions = await page.getByRole('heading', { name: t.headings[4] }).boundingBox();
      const bottom = await register.last().boundingBox();
      expect(bottom?.y).toBeGreaterThan(questions?.y ?? Number.POSITIVE_INFINITY);
      await register.last().click();
      await expect(page).toHaveURL('/register', SLOW);
      await page.goto('/');
      await logIn.last().click();
      await expect(page).toHaveURL('/login', SLOW);
    });
  });
}

test('zalogowany gracz ma na górze i na dole wejście do gry i wylogowanie', async ({ page }) => {
  await registerPlayer(page.request);
  await page.goto('/');
  await expect(link(page, 'Wejdź do gry')).toHaveCount(2);
  await expect(button(page, 'Wyloguj się')).toHaveCount(2);
  for (const enter of await link(page, 'Wejdź do gry').all()) {
    await expect(enter).toHaveAttribute('href', '/game');
  }
  await expect(link(page, PL.register)).toHaveCount(0);
  await expect(link(page, PL.logIn)).toHaveCount(0);

  await button(page, 'Wyloguj się').last().click();
  await expect(link(page, PL.logIn)).toHaveCount(2, SLOW);
  await expect(link(page, 'Wejdź do gry')).toHaveCount(0);
});

test('film rusza sam, staje poza ekranem, a pauza gracza trwa', async ({ page }) => {
  await page.goto('/');
  await expectPlaying(page);
  await expect(video(page)).toHaveJSProperty('muted', true);
  await expect(video(page)).toHaveJSProperty('loop', true);
  await expect(pause(page)).toBeInViewport({ ratio: 1 });

  await scrollAway(page);
  await expectStopped(page);
  await scrollBack(page);
  await expectPlaying(page);

  await pause(page).click();
  await expect(play(page)).toBeVisible();
  await expectStopped(page);
  await scrollAway(page);
  await scrollBack(page);
  await expectStopped(page);

  await play(page).click();
  await expectPlaying(page);
});

test('gdy film się nie wczyta, zostaje kadr, a strona działa', async ({ page }) => {
  await page.route('**/*.mp4', (route) => route.abort());
  await page.goto('/');
  await expect.poll(() => films.length, SLOW).toBeGreaterThan(0);
  await expect(pause(page)).toHaveCount(0);
  await expect(play(page)).toHaveCount(0);
  await expect(video(page)).toBeVisible();
  const poster = await page.request.get((await video(page).getAttribute('poster')) ?? '');
  expect(poster.status()).toBe(200);

  await page.getByRole('button', { name: 'Uprawy' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await link(page, PL.register).first().click();
  await expect(page).toHaveURL('/register', SLOW);

  // Przeglądarka sama zgłasza przerwane pobieranie; innych błędów nie ma.
  const other = errors.filter((text) => !text.includes('net::ERR_FAILED'));
  errors.splice(0, errors.length, ...other);
});

test('poniżej 1280 px jest komunikat, a film się nie pobiera', async ({ page }) => {
  await page.setViewportSize({ width: 1279, height: 720 });
  await page.goto('/');
  await expect(page.getByTestId('min-width-notice')).toBeVisible();
  await expect(video(page)).toBeHidden();
  await page.waitForLoadState('networkidle');
  expect(films).toEqual([]);
});

test.describe('ograniczone animacje', () => {
  test.use({ contextOptions: { reducedMotion: 'reduce' } });

  test('film czeka na przycisk i dopiero wtedy się pobiera', async ({ page }) => {
    await page.goto('/');
    await page.waitForLoadState('networkidle');
    await expect(play(page)).toBeInViewport({ ratio: 1 });
    await expectStopped(page);
    expect(films).toEqual([]);

    await play(page).click();
    await expectPlaying(page);
    await expect(pause(page)).toBeVisible();
    expect(films.length).toBeGreaterThan(0);
  });

  test.describe('po angielsku', () => {
    test.use({ locale: 'en-US' });

    test('obrazy galerii powiększa i zamyka klawiatura i mysz', async ({ page }) => {
      await page.goto('/');
      const dialog = page.getByRole('dialog');
      const close = dialog.getByRole('button', { name: 'Close', exact: true });
      const images = page.locator('main button[aria-haspopup="dialog"]');
      expect(await images.count()).toBeGreaterThanOrEqual(4);
      expect(await images.count()).toBeLessThanOrEqual(6);

      const first = images.first();
      const focused = () => first.evaluate((element) => element === document.activeElement);
      await button(page, 'Play the film').focus();
      for (let presses = 0; presses < 5 && !(await focused()); presses++) {
        await page.keyboard.press('Tab');
      }
      await expect(first).toBeFocused();

      const thumbnail = await first.locator('img').boundingBox();
      await page.keyboard.press('Enter');
      await expect(close).toBeFocused();
      const picture = dialog.getByRole('img', { name: /^Wooden cottages in the snow/ });
      await expect(picture).toBeVisible();
      await expect
        .poll(() => picture.evaluate((image: HTMLImageElement) => image.naturalWidth), SLOW)
        .toBeGreaterThan(0);
      expect((await picture.boundingBox())?.width).toBeGreaterThan(thumbnail?.width ?? 0);
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(first).toBeFocused();

      await page.keyboard.press('Enter');
      await expect(close).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(dialog).toHaveCount(0);
      await expect(first).toBeFocused();

      // Kreator ma napisy w obrazie, więc musi być w języku strony.
      const creator = images.filter({ hasText: 'Character creator' });
      await creator.click();
      await expect(dialog.getByRole('img')).toHaveAttribute('src', /creator\.en/);
      await close.click();
      await expect(dialog).toHaveCount(0);
      await expect(creator).toBeFocused();

      await creator.click();
      await expect(dialog).toBeVisible();
      await page.mouse.click(5, 5);
      await expect(dialog).toHaveCount(0);
      await expect(creator).toBeFocused();
    });
  });
});
