import { expect, type Page, test } from '@playwright/test';
import { choose, GRASS, openGame, registerWithFarm, SLOW } from './sparse-farm';

test.describe.configure({ timeout: 180_000 });
test.use({
  locale: 'pl-PL',
  contextOptions: { reducedMotion: 'reduce' },
  viewport: { width: 1280, height: 360 },
});

declare global {
  interface Window {
    /** Każdy utworzony kontekst i każde odtworzenie: pętla to muzyka, reszta to efekty. */
    __audio?: { contexts: AudioContext[]; music: number; effects: number };
  }
}

/** Także ostrzeżenia: przeglądarka zgłasza nimi dźwięk włączony bez czynności gracza. */
let problems: string[] = [];

test.beforeEach(async ({ page }) => {
  problems = [];
  page.on('console', (message) => {
    const text = message.text();
    const aboutAudio = message.type() === 'warning' && /audio/i.test(text);
    if (message.type() === 'error' || aboutAudio) problems.push(text);
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await page.addInitScript(() => {
    const seen = { contexts: [] as AudioContext[], music: 0, effects: 0 };
    window.__audio = seen;
    // Playwright, gdy nagrywa ślad, sam zalicza stronie czynność gracza. Tu liczy się tylko
    // prawdziwa mysz i klawiatura.
    let active = false;
    for (const type of ['pointerdown', 'keydown']) {
      window.addEventListener(type, () => (active = true), { capture: true });
    }
    Object.defineProperty(navigator.userActivation, 'hasBeenActive', { get: () => active });
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        seen.contexts.push(this);
      }
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...times) {
      seen[this.loop ? 'music' : 'effects'] += 1;
      return start.apply(this, times);
    };
  });
});

test.afterEach(() => {
  expect(problems).toEqual([]);
});

const audio = (page: Page) =>
  page.evaluate(() => ({
    states: window.__audio?.contexts.map(({ state }) => state),
    music: window.__audio?.music,
    effects: window.__audio?.effects ?? 0,
  }));

const toggle = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('dźwięk rusza po pierwszym kliknięciu, pracuje z postacią i milknie w tle', async ({
  page,
}) => {
  await registerWithFarm(page);
  await openGame(page);
  expect(await audio(page)).toEqual({ states: [], music: 0, effects: 0 });

  await toggle(page, 'Efekty dźwiękowe').click();
  await expect.poll(() => audio(page), SLOW).toEqual({ states: ['running'], music: 1, effects: 0 });

  // Wyciszona praca, potem słyszalna: licznik rośnie bez żadnego kliknięcia.
  await choose(page, GRASS, 'Oczyść Energia: 1 Czas: 2:00');
  await expect
    .poll(() => page.evaluate(() => window.__farmTest?.character()), SLOW)
    .toMatchObject({ animation: 'mow' });
  expect((await audio(page)).effects).toBe(0);
  await toggle(page, 'Efekty dźwiękowe').click();
  const { effects } = await audio(page);
  await expect.poll(async () => (await audio(page)).effects, SLOW).toBeGreaterThan(effects + 1);

  const setHidden = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { configurable: true, value });
      document.dispatchEvent(new Event('visibilitychange'));
    }, hidden);
  await setHidden(true);
  await expect.poll(async () => (await audio(page)).states, SLOW).toEqual(['suspended']);
  await setHidden(false);
  await expect.poll(async () => (await audio(page)).states, SLOW).toEqual(['running']);
  expect((await audio(page)).music).toBe(1);
});

for (const { lang, locale, scene, group, music, effects, language } of [
  {
    lang: 'pl',
    locale: 'pl-PL',
    scene: 'Zimowa mapa osady',
    group: 'Dźwięk',
    music: 'Muzyka',
    effects: 'Efekty dźwiękowe',
    language: 'Język',
  },
  {
    lang: 'en',
    locale: 'en-US',
    scene: 'Winter map of the settlement',
    group: 'Sound',
    music: 'Music',
    effects: 'Sound effects',
    language: 'Language',
  },
] as const) {
  test.describe(`wyciszanie: ${lang}`, () => {
    test.use({ locale });

    test('działa z klawiatury, osobno, i zostaje po odświeżeniu', async ({ page }) => {
      await registerWithFarm(page, {}, lang);
      await openGame(page, scene);
      const controls = page.getByRole('group', { name: group, exact: true });
      await expect(controls.getByRole('button')).toHaveCount(2);
      for (const name of [music, effects]) {
        await expect(toggle(page, name)).toHaveAttribute('aria-pressed', 'true');
      }

      await toggle(page, music).focus();
      await page.keyboard.press('Space');
      await expect(toggle(page, music)).toHaveAttribute('aria-pressed', 'false');
      await page.keyboard.press('Tab');
      await expect(toggle(page, effects)).toBeFocused();

      await openGame(page, scene);
      await expect(toggle(page, music)).toHaveAttribute('aria-pressed', 'false');
      await expect(toggle(page, effects)).toHaveAttribute('aria-pressed', 'true');
      // Wyciszona muzyka nie rusza, chociaż efekty działają.
      await toggle(page, effects).click();
      await toggle(page, effects).click();
      await expect.poll(async () => (await audio(page)).states, SLOW).toEqual(['running']);
      expect((await audio(page)).music).toBe(0);

      const above = await page.getByRole('form', { name: language }).boundingBox();
      const box = await controls.boundingBox();
      if (!above || !box) throw new Error('Nie widać przełączników');
      expect(box.y).toBeGreaterThanOrEqual(above.y + above.height);
      expect(box.x + box.width).toBeCloseTo(above.x + above.width, 0);
      await expect(controls).toBeInViewport({ ratio: 1 });
    });
  });
}

test('gra tylko z widocznymi wyłącznikami: nie na ekranie błędu ani w wąskim oknie', async ({
  page,
}) => {
  await registerWithFarm(page);
  await page.route('**/api/farm', (route) => route.fulfill({ status: 500 }));
  await page.goto('/game');
  const retry = page.getByRole('button', { name: 'Spróbuj ponownie' });
  await retry.click(SLOW);
  await expect(retry).toBeVisible(SLOW);
  expect(await audio(page)).toEqual({ states: [], music: 0, effects: 0 });

  // Klik sprzed wczytania mapy wystarczy, żeby muzyka ruszyła razem z wyłącznikami.
  await page.unroute('**/api/farm');
  await retry.click();
  await expect(toggle(page, 'Muzyka')).toBeVisible(SLOW);
  await expect.poll(() => audio(page), SLOW).toEqual({ states: ['running'], music: 1, effects: 0 });

  await page.setViewportSize({ width: 1279, height: 360 });
  await expect.poll(async () => (await audio(page)).states, SLOW).toEqual(['closed']);

  // Przeglądarka sama wypisuje oba nieudane żądania.
  expect(problems).toEqual(Array(2).fill(expect.stringContaining('500')));
  problems = [];
});

test('po wylogowaniu nic nie gra', async ({ page }) => {
  await registerWithFarm(page);
  await openGame(page);
  await toggle(page, 'Muzyka').click();
  await toggle(page, 'Muzyka').click();
  await expect.poll(async () => (await audio(page)).states, SLOW).toEqual(['running']);

  await page.getByRole('button', { name: 'Wyloguj' }).click();
  await page.waitForURL((url) => url.pathname === '/', SLOW);
  await page.mouse.click(5, 300);
  expect(await audio(page)).toEqual({ states: [], music: 0, effects: 0 });
});

test('podgląd odgrywa każdy dźwięk', async ({ page }) => {
  await page.goto('/dev/sound');
  await expect(page.getByRole('heading', { level: 1, name: 'Podgląd dźwięków' })).toBeVisible();
  await page.mouse.click(5, 300);
  await expect.poll(() => audio(page), SLOW).toEqual({ states: ['running'], music: 1, effects: 0 });
  for (const name of ['Koszenie', 'Rąbanie', 'Kopanie grządki', 'Sianie', 'Zbiór']) {
    const before = (await audio(page)).effects;
    // Praca i kliknięcie przycisku; poprzednia praca musi się skończyć.
    await page.waitForTimeout(900);
    await page.getByRole('button', { name, exact: true }).click();
    await expect.poll(async () => (await audio(page)).effects).toBe(before + 2);
  }
});
