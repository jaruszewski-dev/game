import { expect, type Page, test } from '@playwright/test';
import { registerPlayer } from './player';

const SLOW = { timeout: 30_000 };
test.describe.configure({ timeout: 90_000 });
test.use({
  locale: 'pl-PL',
  // Widoczny pasek przewijania zabiera szerokość, tak jak u gracza.
  launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] },
});

const PL = {
  locale: 'pl-PL',
  // Kolejność sekcji ze specki 06.
  headings: [
    'Osada',
    'Zima, która się zasiedziała',
    'Jak się gra',
    'Galeria',
    'Chata stoi otworem',
  ],
  tagline: 'Mróz trzyma, piec grzeje, ziemia czeka na gospodarza.',
  texts: ['Miała zostać do marca.', 'ceny na rynku zmieniają się co godzinę.'],
  register: 'Załóż konto',
  logIn: 'Zaloguj się',
};
const EN: typeof PL = {
  locale: 'en-US',
  headings: ['Osada', 'The winter that overstayed', 'How to play', 'Gallery', 'The door is open'],
  tagline: 'The frost holds, the stove is warm, the land awaits its keeper.',
  texts: ['It was supposed to leave in March.', 'market prices change every hour.'],
  register: 'Create account',
  logIn: 'Log in',
};

const errors: string[] = [];
const films: string[] = [];
const posters: string[] = [];
test.beforeEach(({ page }) => {
  errors.length = 0;
  films.length = 0;
  posters.length = 0;
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('request', (request) => {
    if (request.url().includes('.mp4')) films.push(request.url());
    if (request.url().includes('/video/poster')) posters.push(request.url());
  });
});
test.afterEach(() => expect(errors).toEqual([]));

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
const banner = (page: Page) => page.getByRole('banner');
const footer = (page: Page) => page.getByRole('contentinfo');
const video = (page: Page) => page.locator('video');
const pause = (page: Page) => button(page, 'Zatrzymaj film');
const play = (page: Page) => button(page, 'Odtwórz film');
const filmTime = (page: Page) => video(page).evaluate((film: HTMLVideoElement) => film.currentTime);

/** Nazwy pobranych plików bez powtórzeń: film idzie w kawałkach, więc jeden plik to wiele żądań. */
const files = (urls: string[]) => [...new Set(urls.map((url) => new URL(url).pathname))];
const film = (size: string, codec: 'av1' | 'h264') => `/video/game-${size}.${codec}.mp4`;
const posterImage = (page: Page) => page.locator('.ui-screen img');
const currentFilm = (page: Page) =>
  video(page).evaluate((element: HTMLVideoElement) => new URL(element.currentSrc).pathname);

/** Przerwane przez test pobieranie przeglądarka sama zgłasza w konsoli; inne błędy zostają. */
function forgetAbortedRequests() {
  const other = errors.filter((text) => !text.includes('net::ERR_FAILED'));
  errors.splice(0, errors.length, ...other);
}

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

    test('sekcje, przyciski na górze i na dole, stopka, podgląd linku', async ({
      page,
      request,
    }) => {
      await page.goto('/');
      const register = link(page, t.register);
      const logIn = link(page, t.logIn);

      // Bez przewijania w oknie 1280x720.
      const title = page.getByRole('heading', { level: 1, name: t.headings[0], exact: true });
      const top = [
        title,
        banner(page).getByRole('link', { name: t.register, exact: true }),
        banner(page).getByRole('link', { name: t.logIn, exact: true }),
        page.getByText(t.tagline),
      ];
      for (const element of top) {
        await expect(element).toBeInViewport({ ratio: 1 });
      }
      await expect(video(page)).toBeInViewport();

      const headings = await page
        .getByRole('heading')
        .evaluateAll((all) => all.map((one) => ({ tag: one.tagName, text: one.textContent })));
      // Pełna lista: sekcji pytań nie ma.
      expect(headings.map(({ text }) => text)).toEqual(t.headings);
      expect(headings.map(({ tag }) => tag)).toEqual(['H1', ...headings.slice(1).map(() => 'H2')]);
      for (const text of [t.tagline, ...t.texts]) {
        await expect(page.getByRole('main')).toContainText(text);
      }
      expect(await page.locator('main img:not([alt]), main img[alt=""]').count()).toBe(0);

      await expect(footer(page)).toHaveText(`Osada${new Date().getFullYear()}`);
      await expect(footer(page).getByRole('link')).toHaveCount(0);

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
      const gallery = await page.getByRole('heading', { name: t.headings[3] }).boundingBox();
      const bottom = await register.last().boundingBox();
      expect(bottom?.y).toBeGreaterThan(gallery?.y ?? Number.POSITIVE_INFINITY);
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

  await expect(banner(page).getByRole('link', { name: 'Wejdź do gry' })).toBeVisible();
  await banner(page).getByRole('button', { name: 'Wyloguj się' }).click();
  await expect(link(page, PL.logIn)).toHaveCount(2, SLOW);
  await expect(link(page, 'Wejdź do gry')).toHaveCount(0);
});

test('przełącznik języka jest w nagłówku, a na innych stronach w rogu', async ({ page }) => {
  const switcher = page.getByRole('form', { name: 'Język' });
  for (const [name, path] of [
    [PL.logIn, '/login'],
    [PL.register, '/register'],
  ] as const) {
    await page.goto('/');
    await expect(switcher).toHaveCount(1);
    await expect(banner(page).getByRole('form', { name: 'Język' })).toBeVisible();

    await banner(page).getByRole('link', { name, exact: true }).click();
    await expect(page).toHaveURL(path, SLOW);
    await expect(banner(page)).toHaveCount(0);
    await expect(footer(page)).toHaveCount(0);
    await expect(switcher).toHaveCount(1);
    const box = await switcher.boundingBox();
    const width = await page.evaluate(() => document.documentElement.clientWidth);
    expect(box?.y).toBe(12);
    expect(width - (box?.x ?? 0) - (box?.width ?? 0)).toBeCloseTo(16, 0);

    await page.goBack();
    await expect(banner(page).getByRole('form', { name: 'Język' })).toBeVisible(SLOW);
    await expect(switcher).toHaveCount(1);
  }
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

for (const { deviceScaleFactor, size, width } of [
  { deviceScaleFactor: 1, size: '720p', width: 1280 },
  { deviceScaleFactor: 1.5, size: '1080p', width: 1920 },
  { deviceScaleFactor: 2, size: '1440p', width: 2560 },
]) {
  test.describe(`gęstość pikseli ${deviceScaleFactor}`, () => {
    test.use({ deviceScaleFactor });

    test(`pobiera się jeden film i jeden kadr ${size}`, async ({ page }) => {
      await page.goto('/');
      await expectPlaying(page);
      await expect(video(page)).toHaveJSProperty('videoWidth', width);
      await expect(posterImage(page)).toHaveJSProperty('complete', true);
      await expect(posterImage(page)).toHaveJSProperty('naturalWidth', width);
      expect(files(films)).toEqual([film(size, 'av1')]);
      expect(files(posters)).toEqual([`/video/poster-${size}.webp`]);
      expect(posters).toHaveLength(1);
    });
  });
}

test('przeglądarka bez AV1 gra H.264 i nie pobiera AV1', async ({ page }) => {
  // Chromium zawsze zna AV1, więc test podmienia nazwę kodeka na taką, której nie zna.
  await page.addInitScript(() => {
    const setAttribute = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (name, value) {
      setAttribute.call(this, name, name === 'type' ? value.replace('av01', 'zz01') : value);
    };
  });
  await page.goto('/');
  await expectPlaying(page);
  await expect(pause(page)).toBeVisible();
  expect(await currentFilm(page)).toBe(film('720p', 'h264'));
  expect(files(films)).toEqual([film('720p', 'h264')]);
});

test('gdy AV1 się nie wczyta, gra H.264', async ({ page }) => {
  await page.route('**/*.av1.mp4', (route) => route.abort());
  await page.goto('/');
  await expectPlaying(page);
  await expect(pause(page)).toBeVisible();
  expect(await currentFilm(page)).toBe(film('720p', 'h264'));
  expect(files(films)).toEqual([film('720p', 'av1'), film('720p', 'h264')]);
  forgetAbortedRequests();
});

test('zmiana wielkości okna nie zmienia pliku i nie zaczyna filmu od nowa', async ({ page }) => {
  await page.goto('/');
  await expectPlaying(page);
  await video(page).evaluate((element: HTMLVideoElement) => {
    const events: string[] = [];
    Object.assign(window, { filmEvents: events });
    for (const name of ['pause', 'emptied', 'loadstart', 'seeking']) {
      element.addEventListener(name, () => events.push(name));
    }
  });
  const filmEvents = () =>
    page.evaluate(() => (window as unknown as { filmEvents: string[] }).filmEvents);
  let time = await filmTime(page);
  const expectContinued = async () => {
    await expectPlaying(page);
    const now = await filmTime(page);
    expect(now).toBeGreaterThan(time);
    time = now;
    expect(files(films)).toEqual([film('720p', 'av1')]);
    expect(await currentFilm(page)).toBe(film('720p', 'av1'));
  };

  for (const width of [1900, 3000, 1400]) {
    await page.setViewportSize({ width, height: 800 });
    await expectContinued();
  }
  expect(await filmEvents()).toEqual([]);

  // Zwężenie poniżej 1280 px chowa film, a powiększenie strony zmienia gęstość pikseli.
  await page.setViewportSize({ width: 1279, height: 800 });
  await expect(video(page)).toBeHidden();
  await expect(video(page)).toHaveJSProperty('paused', true);
  const client = await page.context().newCDPSession(page);
  await client.send('Emulation.setDeviceMetricsOverride', {
    width: 1400,
    height: 800,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await expect.poll(() => page.evaluate(() => devicePixelRatio)).toBe(2);
  await expectContinued();
  expect(await filmEvents()).toEqual(['pause']);
});

test('gdy film się nie wczyta, zostaje kadr, a strona działa', async ({ page }) => {
  await page.route('**/*.mp4', (route) => route.abort());
  await page.goto('/');
  await expect.poll(() => films.length, SLOW).toBeGreaterThan(0);
  await expect(pause(page)).toHaveCount(0);
  await expect(play(page)).toHaveCount(0);
  await expect(video(page)).toBeVisible();
  // Próbowane są oba formaty, każdy raz.
  await expect
    .poll(() => films.map((url) => new URL(url).pathname), SLOW)
    .toEqual([film('720p', 'av1'), film('720p', 'h264')]);
  const poster = posterImage(page);
  await expect(poster).toBeVisible();
  await expect
    .poll(() => poster.evaluate((image: HTMLImageElement) => image.naturalWidth))
    .toBe(1280);

  await page.getByRole('button', { name: 'Uprawy' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await link(page, PL.register).first().click();
  await expect(page).toHaveURL('/register', SLOW);

  forgetAbortedRequests();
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

  test('cała treść trzyma te same krawędzie w każdej szerokości okna', async ({ page }) => {
    await page.goto('/');
    const section = (name: string) => page.getByRole('region', { name, exact: true });
    const images = page.locator('main button[aria-haspopup="dialog"]');
    // Lewa krawędź pierwszego elementu i prawa ostatniego.
    const rows = {
      nagłówek: [banner(page).getByRole('link').first(), banner(page).getByRole('link').last()],
      wideo: [page.locator('.ui-screen'), page.locator('.ui-screen')],
      fabuła: [section('Zima, która się zasiedziała'), section('Zima, która się zasiedziała')],
      kroki: [page.locator('main ol > li').first(), page.locator('main ol > li').last()],
      galeria: [images.first(), images.nth(2)],
      zachęta: [section('Chata stoi otworem'), section('Chata stoi otworem')],
      stopka: [footer(page).locator('> div'), footer(page).locator('> div')],
    };

    for (const width of [1280, 1920, 3000]) {
      await page.setViewportSize({ width, height: 720 });
      const { client, scroll } = await page.evaluate(() => ({
        client: document.documentElement.clientWidth,
        scroll: document.documentElement.scrollWidth,
      }));
      expect(client, 'pasek przewijania jest widoczny').toBeLessThan(width);
      expect(scroll, `bez przewijania w bok przy ${width}`).toBe(client);

      const left = (client - 1200) / 2;
      for (const [name, [first, last]] of Object.entries(rows)) {
        const start = await first?.boundingBox();
        const end = await last?.boundingBox();
        const message = `${name} przy ${width}`;
        expect(Math.abs((start?.x ?? 0) - left), message).toBeLessThanOrEqual(1);
        expect(
          Math.abs((end?.x ?? 0) + (end?.width ?? 0) - left - 1200),
          message,
        ).toBeLessThanOrEqual(1);
      }
      for (const bar of [banner(page), footer(page)]) {
        expect((await bar.boundingBox())?.width).toBe(client);
      }
    }
  });

  test('zdanie o grze ma własne tło, więc obraz pod stroną nie psuje kontrastu', async ({
    page,
  }) => {
    await page.goto('/');
    const contrast = await page.getByText(PL.tagline).evaluate((element) => {
      const luminance = (color: string) => {
        const [r = 0, g = 0, b = 0] = (color.match(/[\d.]+/g) ?? []).map((channel) => {
          const value = Number(channel) / 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const style = getComputedStyle(element);
      // Tylko pełny kolor `rgb(...)`: przez `rgba(...)` widać obraz pod stroną.
      if (!style.backgroundColor.startsWith('rgb(')) return 0;
      const text = luminance(style.color);
      const plate = luminance(style.backgroundColor);
      return (Math.max(text, plate) + 0.05) / (Math.min(text, plate) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(4.5);
  });

  test('nagłówek zostaje przy przewijaniu i nie zasłania fokusu', async ({ page }) => {
    await page.goto('/');
    await scrollAway(page);
    await expect(banner(page)).toBeInViewport({ ratio: 1 });
    expect((await banner(page).boundingBox())?.y).toBe(0);
    await banner(page).getByRole('link', { name: 'Osada', exact: true }).click();
    await expect.poll(() => page.evaluate(() => scrollY)).toBe(0);

    /** Przechodzi klawiszem całą treść; zwraca nazwy elementów i te, które zasłania nagłówek. */
    const walk = async (key: string) => {
      const seen: string[] = [];
      const covered: string[] = [];
      for (let presses = 0; presses < 40; presses++) {
        await page.keyboard.press(key);
        const focus = await page.evaluate(() => {
          const element = document.activeElement;
          if (!element?.closest('main')) return null;
          const bar = document.querySelector('header')?.getBoundingClientRect();
          const box = element.getBoundingClientRect();
          return {
            name: element.getAttribute('aria-label') ?? element.textContent ?? '',
            covered: box.top < (bar?.bottom ?? 0),
          };
        });
        if (focus) {
          seen.push(focus.name);
          if (focus.covered) covered.push(focus.name);
        } else if (seen.length > 0) break;
      }
      return { seen, covered };
    };

    const down = await walk('Tab');
    // Film, galeria i dwa przyciski na dole.
    expect(down.seen.length).toBeGreaterThanOrEqual(7);
    expect(down.covered).toEqual([]);
    await link(page, PL.register).last().focus();
    await page.keyboard.press('Tab');
    const up = await walk('Shift+Tab');
    expect(up.seen.length).toBeGreaterThanOrEqual(7);
    expect(up.covered).toEqual([]);
  });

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
