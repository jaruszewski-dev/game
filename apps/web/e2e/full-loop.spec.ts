import { randomUUID } from 'node:crypto';
import { START_MAP } from '@osada/game-data';
import { expect, type Page, test } from '@playwright/test';
import { PASSWORD, registerPlayer } from './player';
import { bar, choose, clockHeader, GRASS, openGame, readFarm, SLOW } from './sparse-farm';

// Cała pętla z prawdziwą farmą startową, tylko przez interfejs: bez wstawiania stanu do bazy
// i bez komend wysyłanych obok gry. Liczby z docs/specs/01-rozgrywka.md i 04-ekonomia.md.
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const NONE = { grain: 0, potato: 0, carrot: 0, tomato: 0 };

const TEXTS = {
  pl: {
    email: 'Adres e-mail',
    password: 'Hasło',
    register: 'Załóż konto',
    creator: 'Nowy osadnik',
    submit: 'Wprowadź się',
    scene: 'Zimowa mapa osady',
    coins: 'Monety',
  },
  en: {
    email: 'E-mail address',
    password: 'Password',
    register: 'Create account',
    creator: 'New settler',
    submit: 'Move in',
    scene: 'Winter map of the settlement',
    coins: 'Coins',
  },
};

// Pełną mapę programowy WebGL rysuje wolno, a pętla ma kilkanaście kroków.
test.describe.configure({ timeout: 300_000 });

// Okno ma zwykłą wysokość, bo w niskim przyciski sklepu i rynku są poza ekranem.
test.use({ contextOptions: { reducedMotion: 'reduce' }, actionTimeout: SLOW.timeout });

let errors: string[] = [];

test.beforeEach(({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`);
  });
  page.on('pageerror', (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const coins = (page: Page, label: string) =>
  page.locator('.ui-counter').filter({ hasText: label }).locator('.sr-only');
const modelCounts = (page: Page) => page.evaluate(() => window.__farmTest?.modelCounts());

/** Rejestracja i kreator w formularzach, aż do narysowanej mapy. */
async function settleIn(page: Page, t: (typeof TEXTS)['pl']) {
  await page.goto('/register');
  await page.getByLabel(t.email, { exact: true }).fill(`${randomUUID()}@example.com`);
  await page.getByLabel(t.password, { exact: true }).fill(PASSWORD);
  await button(page, t.register).click();

  await expect(page).toHaveURL('/character', SLOW);
  await expect(page.getByRole('heading', { level: 1, name: t.creator })).toBeVisible(SLOW);
  // Scenę tworzy dopiero przeglądarka, więc płótno znaczy, że formularz już działa.
  await expect(page.locator('canvas')).toBeVisible(SLOW);
  await button(page, t.submit).click();

  await expect(page).toHaveURL('/game', SLOW);
  await expect(page.getByLabel(t.scene)).toBeVisible(SLOW);
}

/** Wykonuje czynność gracza i czeka, aż serwer przyjmie wszystkie jej komendy. */
async function confirmed(page: Page, act: () => Promise<unknown>, commands = 1) {
  let accepted = 0;
  const answered = page.waitForResponse((response) => {
    if (new URL(response.url()).pathname !== '/api/commands') return false;
    expect(response.status()).toBe(200);
    accepted += 1;
    return accepted === commands;
  }, SLOW);
  await act();
  await (await answered).finished();
}

test.describe('pl', () => {
  test.use({ locale: 'pl-PL' });

  test('od rejestracji do nasion kupionych za sprzedany plon', async ({ page }) => {
    // Od piątej minuty godziny: pętla trwa 18 minut, więc cena rynku się w niej nie zmieni.
    const now = Date.now();
    let offset = (Math.floor(now / HOUR) + 1) * HOUR + 5 * MINUTE - now;
    await page.setExtraHTTPHeaders(clockHeader(offset));
    /** Najpierw serwer, potem gracz: inaczej gra wyprzedziłaby serwer. */
    const skip = async (ms: number) => {
      offset += ms;
      await page.setExtraHTTPHeaders(clockHeader(offset));
      await page.clock.fastForward(ms);
    };
    let farmReads = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/farm') farmReads += 1;
    });

    await page.clock.install();
    await settleIn(page, TEXTS.pl);
    const start = await modelCounts(page);
    expect(Object.values(start ?? {}).reduce((sum, count) => sum + count, 0)).toBe(
      START_MAP.obstacles.length + START_MAP.buildings.length,
    );
    await expect(coins(page, 'Monety')).toHaveText('50');

    await confirmed(page, () => choose(page, GRASS, 'Oczyść Energia: 1 Czas: 2:00'));
    await expect(bar(page, 'Oczyszczanie')).toBeVisible(SLOW);
    await skip(2 * MINUTE);
    const cleared = { ...start, tallGrass: (start?.tallGrass ?? 0) - 1 };
    await expect.poll(() => modelCounts(page), SLOW).toEqual(cleared);

    await confirmed(page, () => choose(page, GRASS, 'Zrób grządkę Energia: 1 Czas: 5:00'));
    await expect(bar(page, 'Przygotowanie grządki')).toBeVisible(SLOW);
    await skip(5 * MINUTE);
    await expect.poll(() => modelCounts(page), SLOW).toEqual({ ...cleared, bed: 1 });

    // Trzy nasiona zostawiają 5 monet: na czwarte trzeba zarobić.
    const shop = page.getByRole('dialog', { name: 'Sklep z nasionami' });
    const buy = shop.getByRole('button', { name: 'Kup: Zboże' });
    await button(page, 'Sklep').click();
    await confirmed(page, () => buy.click({ clickCount: 3 }), 3);
    await expect(coins(page, 'Monety')).toHaveText('5');
    await expect(buy).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(shop).toHaveCount(0);

    await confirmed(page, () => choose(page, GRASS, 'Zboże Masz: 3 Energia: 1 Czas: 0:30'));
    await expect(bar(page, 'Sianie')).toBeVisible(SLOW);
    await skip(30 * SECOND);
    await expect
      .poll(() => modelCounts(page), SLOW)
      .toEqual({ ...cleared, bed: 1, 'grain-sown': 1 });
    await skip(10 * MINUTE);
    await expect
      .poll(() => modelCounts(page), SLOW)
      .toEqual({ ...cleared, bed: 1, 'grain-ready': 1 });

    await confirmed(page, () => choose(page, GRASS, 'Zbierz plon Energia: 0 Czas: 0:10'));
    await expect(bar(page, 'Zbiór')).toBeVisible(SLOW);
    await skip(10 * SECOND);
    await expect.poll(() => modelCounts(page), SLOW).toEqual({ ...cleared, bed: 1 });

    await button(page, 'Rynek').click();
    const market = page.getByRole('dialog', { name: 'Rynek' });
    const grain = market.getByRole('listitem').filter({ hasText: 'Zboże' });
    await expect(grain).toContainText('Masz: 1', SLOW);
    const sell = grain.getByRole('button', { name: /^Sprzedaj za \d+: Zboże$/ });
    const price = Number((await sell.getAttribute('aria-label'))?.match(/\d+/)?.[0]);
    expect(price).toBeGreaterThanOrEqual(15);
    await confirmed(page, () => sell.click());
    await expect(coins(page, 'Monety')).toHaveText(String(5 + price));
    await expect(grain).toContainText('Masz: 0');
    await page.keyboard.press('Escape');
    await expect(market).toHaveCount(0);

    await button(page, 'Sklep').click();
    await expect(buy).toBeEnabled();
    await confirmed(page, () => buy.click());
    await expect(coins(page, 'Monety')).toHaveText(String(price - 10));
    await expect(shop.getByRole('listitem').filter({ hasText: 'Zboże' })).toContainText('Masz: 3');

    // Gra wczytała farmę raz i resztę policzyła sama; serwer ma dojść do tego samego.
    expect(farmReads).toBe(1);
    const { revision, state } = await readFarm(page, offset);
    expect(revision).toBe(9);
    expect(state).toMatchObject({
      coins: price - 10,
      xp: 4,
      energy: { value: 20 },
      inventory: { seeds: { ...NONE, grain: 3 }, products: NONE },
      queue: { actions: [] },
    });
    const isWorkedTile = ({ x, y }: { x: number; y: number }) => x === GRASS.x && y === GRASS.y;
    expect(state.objects.filter(isWorkedTile)).toEqual([
      expect.objectContaining({ type: 'bed', crop: null }),
    ]);
    expect(state.objects.filter((object: typeof GRASS) => !isWorkedTile(object))).toEqual(
      START_MAP.obstacles
        .filter((obstacle) => !isWorkedTile(obstacle))
        .map((obstacle) => expect.objectContaining(obstacle)),
    );
  });

  test('farma startowa rysuje się w mniej niż 200 wywołaniach', async ({ page }) => {
    await registerPlayer(page.request);
    await openGame(page);
    const drawCalls = () => page.evaluate(() => window.__farmTest?.drawCalls() ?? 0);
    /** Odległość dwóch pól na ekranie maleje przy oddalaniu. */
    const tileSpan = () =>
      page.evaluate((tile) => {
        const left = window.__farmTest?.tileToScreen({ ...tile, x: tile.x - 1 });
        const right = window.__farmTest?.tileToScreen(tile);
        return left && right ? right.x - left.x : 0;
      }, START_MAP.start);

    const near = await drawCalls();
    // Mapa, niebo i śnieg to kilka osobnych wywołań: mniej znaczyłoby zepsuty pomiar.
    expect(near).toBeGreaterThan(5);
    expect(near).toBeLessThan(200);

    const span = await tileSpan();
    // Ząbek kółka oddala o ok. 10%, a przeglądarka łączy ząbki z jednej klatki, więc prawdziwą myszą
    // trwałoby to bardzo długo. Z zapasem: kamera staje na największym oddaleniu, około 68 zamiast 27.
    await page.locator('canvas').evaluate((canvas) => {
      for (let notch = 0; notch < 40; notch++) {
        canvas.dispatchEvent(
          new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true }),
        );
      }
    });
    await expect.poll(tileSpan, SLOW).toBeLessThan(span / 2);
    // Licznik opisuje ostatnią klatkę, a ta musi już być z nowego miejsca kamery.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const far = await drawCalls();
    test.info().annotations.push({ type: 'draw calls', description: `${near}, z daleka ${far}` });
    expect(far).toBeGreaterThan(5);
    expect(far).toBeLessThan(200);
  });
});

test.describe('en', () => {
  test.use({ locale: 'en-US' });

  test('po angielsku: rejestracja, kreator, praca na polu i zakup nasion', async ({ page }) => {
    await settleIn(page, TEXTS.en);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await confirmed(page, () => choose(page, GRASS, 'Clear Energy: 1 Time: 2:00'));
    await expect(bar(page, 'Clearing')).toBeVisible(SLOW);

    await button(page, 'Shop').click();
    const shop = page.getByRole('dialog', { name: 'Seed shop' });
    await confirmed(page, () => shop.getByRole('button', { name: 'Buy: Grain' }).click());
    await expect(coins(page, 'Coins')).toHaveText('35');

    const { revision, state } = await readFarm(page);
    expect(revision).toBe(2);
    expect(state).toMatchObject({
      coins: 35,
      energy: { value: 19 },
      inventory: { seeds: { ...NONE, grain: 1 } },
      queue: { actions: [{ command: { type: 'clear', ...GRASS } }] },
    });
  });
});
