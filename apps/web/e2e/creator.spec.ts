import { randomUUID } from 'node:crypto';
import { createDb, user } from '@osada/db';
import { testDatabaseUrl } from '@osada/db/testing';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { createCharacter, PASSWORD, registerAccount } from './player';

// Programowy WebGL w CI rysuje wolno, więc limity są hojne.
const SLOW = { timeout: 60_000 };
test.describe.configure({ timeout: 180_000 });
// Nieruchoma scena: obraz zmienia się tylko po zmianie wyglądu.
test.use({ contextOptions: { reducedMotion: 'reduce' }, locale: 'pl-PL' });

const PL = {
  browserLocale: 'pl-PL',
  lang: 'pl' as 'pl' | 'en',
  email: 'Adres e-mail',
  password: 'Hasło',
  register: 'Załóż konto',
  loginTitle: 'Logowanie',
  gameScene: 'Zimowa mapa osady',
  title: 'Nowy osadnik',
  text: 'Chata czeka, tylko kto w niej zamieszka? Wybierz dobrze: później nie da się tego zmienić.',
  scene: 'Twoja postać na ośnieżonej polanie',
  gender: 'Płeć',
  genders: ['Kobieta', 'Mężczyzna'],
  hairstyle: 'Fryzura',
  female: ['Warkocze', 'Kok', 'Bob'],
  male: ['Na jeża', 'Zaczesane na bok', 'Loki'],
  hairColor: 'Kolor włosów i brwi',
  hue: 'Odcień',
  saturation: 'Nasycenie',
  brightness: 'Jasność',
  showBack: 'Pokaż tył',
  showFront: 'Pokaż przód',
  submit: 'Wprowadź się',
  errorTitle: 'Nie udało się zapisać',
  error: 'Atrament zamarzł. Spróbuj za chwilę.',
};
type Texts = typeof PL;

const EN: Texts = {
  browserLocale: 'en-US',
  lang: 'en',
  email: 'E-mail address',
  password: 'Password',
  register: 'Create account',
  loginTitle: 'Log in',
  gameScene: 'Winter map of the settlement',
  title: 'New settler',
  text: 'The cabin is ready, but who will live in it? Choose well: this cannot be changed later.',
  scene: 'Your character in a snowy clearing',
  gender: 'Gender',
  genders: ['Woman', 'Man'],
  hairstyle: 'Hairstyle',
  female: ['Braids', 'Bun', 'Bob'],
  male: ['Crew cut', 'Swept aside', 'Curls'],
  hairColor: 'Hair and brow colour',
  hue: 'Hue',
  saturation: 'Saturation',
  brightness: 'Brightness',
  showBack: 'Show back',
  showFront: 'Show front',
  submit: 'Move in',
  errorTitle: 'Could not save',
  error: 'The ink has frozen. Try again shortly.',
};

const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const select = (page: Page, name: string) => page.getByRole('combobox', { name, exact: true });
const slider = (page: Page, name: string) => page.getByRole('slider', { name, exact: true });
const alertIn = (page: Page) => page.getByRole('main').getByRole('alert');
const wheel = (page: Page) => page.locator('.ui-color-wheel-surface');
const swatch = (page: Page) => page.locator('.ui-color-wheel-swatch');

/** Wygląd zapisany w bazie albo `null`, gdy konto nie ma jeszcze postaci. */
async function savedAppearance(email: string) {
  const db = createDb(testDatabaseUrl('e2e'));
  try {
    const [row] = await db
      .select({ appearance: user.appearance })
      .from(user)
      .where(eq(user.email, email));
    if (!row) throw new Error(`Brak konta ${email}`);
    return row.appearance;
  } finally {
    await db.$client.end();
  }
}

/** Scenę tworzy dopiero przeglądarka, więc widoczne płótno znaczy, że formularz już działa. */
async function expectCreator(page: Page, t: Texts) {
  await expect(page).toHaveURL('/character', SLOW);
  await expect(page.getByRole('heading', { level: 1, name: t.title })).toBeVisible(SLOW);
  await expect(page.locator('canvas')).toBeVisible(SLOW);
}

async function expectGame(page: Page, t: Texts) {
  await expect(page).toHaveURL('/game', SLOW);
  await expect(page.getByLabel(t.gameScene)).toBeVisible(SLOW);
  await expect(page.getByRole('heading', { name: t.title })).toHaveCount(0);
}

async function openCreator(page: Page, t: Texts = PL) {
  const { email } = await registerAccount(page.request, t.lang);
  await page.goto('/character');
  await expectCreator(page, t);
  return email;
}

/** Wybór inny niż domyślny w każdym polu; kolor to czysta zieleń. */
async function chooseCurlyGreen(page: Page) {
  await select(page, PL.gender).selectOption('male');
  await select(page, PL.hairstyle).selectOption('curly');
  await slider(page, PL.hue).fill('120');
  await slider(page, PL.saturation).fill('100');
  await slider(page, PL.brightness).fill('100');
}
const CURLY_GREEN = { gender: 'male', hairstyle: 'curly', hairColor: '#00ff00' };

async function expectCurlyGreen(page: Page, t: Texts) {
  await expect(select(page, t.gender)).toHaveValue('male');
  await expect(select(page, t.hairstyle)).toHaveValue('curly');
  await expect(slider(page, t.hue)).toHaveValue('120');
  await expect(slider(page, t.saturation)).toHaveValue('100');
  await expect(slider(page, t.brightness)).toHaveValue('100');
  await expect(swatch(page)).toHaveCSS('background-color', 'rgb(0, 255, 0)');
}

for (const t of [PL, EN]) {
  test.describe(`język ${t.lang}`, () => {
    test.use({ locale: t.browserLocale });

    test('rejestracja prowadzi przez kreator do gry, a kreator nie wraca', async ({ page }) => {
      const email = `${randomUUID()}@example.com`;
      await page.goto('/register');
      await page.getByLabel(t.email, { exact: true }).fill(email);
      await page.getByLabel(t.password, { exact: true }).fill(PASSWORD);
      await button(page, t.register).click();

      await expectCreator(page, t);
      await expect(page.locator('html')).toHaveAttribute('lang', t.lang);
      await expect(page.getByText(t.text, { exact: true })).toBeVisible();
      await expect(page.getByLabel(t.scene)).toBeVisible();
      await expect(page.getByRole('group', { name: t.hairColor, exact: true })).toBeVisible();
      for (const name of [t.hue, t.saturation, t.brightness]) {
        await expect(slider(page, name)).toBeVisible();
      }
      await expect(select(page, t.gender).locator('option')).toHaveText(t.genders);
      await expect(select(page, t.hairstyle).locator('option')).toHaveText(t.female);
      await select(page, t.gender).selectOption('male');
      await expect(select(page, t.hairstyle).locator('option')).toHaveText(t.male);
      await button(page, t.showBack).click();
      await expect(button(page, t.showFront)).toBeVisible();
      await select(page, t.hairstyle).selectOption('sideParted');
      expect(await savedAppearance(email)).toBeNull();

      await button(page, t.submit).click();
      await expectGame(page, t);
      expect(await savedAppearance(email)).toMatchObject({
        gender: 'male',
        hairstyle: 'sideParted',
      });

      await page.reload();
      await expectGame(page, t);
      await page.goto('/character');
      await expectGame(page, t);
    });

    test('nieudany zapis pokazuje błąd i zostawia wybór', async ({ page }) => {
      const email = await openCreator(page, t);
      await select(page, t.gender).selectOption('male');
      await select(page, t.hairstyle).selectOption('curly');
      await slider(page, t.hue).fill('120');
      await slider(page, t.saturation).fill('100');
      await slider(page, t.brightness).fill('100');

      let attempts = 0;
      await page.route('**/api/character', async (route) => {
        attempts += 1;
        if (attempts === 1) await route.abort();
        else await route.fulfill({ status: 500, json: { code: 'INTERNAL_ERROR' } });
      });
      for (const attempt of [1, 2]) {
        await button(page, t.submit).click();
        await expect.poll(() => attempts).toBe(attempt);
        await expect(alertIn(page)).toContainText(t.errorTitle);
        await expect(alertIn(page)).toContainText(t.error);
        await expect(page).toHaveURL('/character');
        await expectCurlyGreen(page, t);
        await expect(button(page, t.submit)).toBeEnabled();
        await expect(button(page, t.submit)).toBeInViewport({ ratio: 1 });
      }
      expect(await savedAppearance(email)).toBeNull();

      await page.unroute('**/api/character');
      await button(page, t.submit).click();
      await expectGame(page, t);
      expect(await savedAppearance(email)).toEqual(CURLY_GREEN);
    });
  });
}

test('bez postaci gra i logowanie prowadzą do kreatora', async ({ page }) => {
  await registerAccount(page.request);
  for (const path of ['/game', '/login']) {
    await page.goto(path);
    await expectCreator(page, PL);
  }
});

test('kreator bez sesji prowadzi do logowania', async ({ page }) => {
  await page.goto('/character');
  await expect(page).toHaveURL('/login', SLOW);
  await expect(page.getByRole('heading', { level: 1, name: PL.loginTitle })).toBeVisible();
});

test('zmiana płci ustawia pierwszą fryzurę tej płci', async ({ page }) => {
  await openCreator(page);
  await expect(select(page, PL.gender)).toHaveValue('female');
  await select(page, PL.hairstyle).selectOption('bob');

  await select(page, PL.gender).selectOption('male');
  await expect(select(page, PL.hairstyle)).toHaveValue('cropped');
  await select(page, PL.hairstyle).selectOption('curly');

  await select(page, PL.gender).selectOption('female');
  await expect(select(page, PL.hairstyle)).toHaveValue('braids');
});

function channels(hex: string) {
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16));
}

/** Pozycja myszy bywa zaokrąglana do piksela, stąd tolerancja. */
function expectCloseColor(actual: number[], expected: number[]) {
  expect(actual).toHaveLength(3);
  for (const [index, value] of expected.entries()) {
    expect(Math.abs((actual[index] ?? Number.NaN) - value)).toBeLessThanOrEqual(4);
  }
}

test('kliknięcie i przeciągnięcie na kole zmienia zapisywany kolor', async ({ page }) => {
  const email = await openCreator(page);
  await slider(page, PL.brightness).fill('100');
  const swatchChannels = () =>
    swatch(page).evaluate((element) =>
      (getComputedStyle(element).backgroundColor.match(/\d+/g) ?? []).map(Number),
    );
  const box = await wheel(page).boundingBox();
  if (!box) throw new Error('Koło nie jest widoczne');

  // Poza krawędzią koła: przeciąganie trwa, a nasycenie zatrzymuje się na maksimum.
  const middleX = box.x + box.width / 2;
  await page.mouse.move(middleX, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(middleX, box.y + box.height + 30, { steps: 4 });
  await page.mouse.up();
  await expect(slider(page, PL.saturation)).toHaveValue('100');
  expectCloseColor(await swatchChannels(), [0, 255, 255]);

  // Na prawo od środka, w połowie promienia: odcień 90 stopni, nasycenie 50%.
  await wheel(page).click({ position: { x: box.width * 0.75, y: box.height / 2 } });
  await expect(slider(page, PL.saturation)).toHaveValue(/^(49|50|51)$/);
  await expect(slider(page, PL.hue)).toHaveValue(/^(89|90|91)$/);
  await expect(slider(page, PL.brightness)).toHaveValue('100');
  const chosen = await swatchChannels();
  expectCloseColor(chosen, [191, 255, 128]);

  await button(page, PL.submit).click();
  await expectGame(page, PL);
  const saved = (await savedAppearance(email)) as { hairColor: string };
  expect(channels(saved.hairColor)).toEqual(chosen);
});

test('suwaki zmieniają kolor, a zapisany wygląd jest taki jak wybrany', async ({ page }) => {
  const email = await openCreator(page);
  await chooseCurlyGreen(page);
  await expectCurlyGreen(page, PL);
  await button(page, PL.submit).click();
  await expectGame(page, PL);
  expect(await savedAppearance(email)).toEqual(CURLY_GREEN);
});

test('podgląd 3D od razu pokazuje każdy wybór', async ({ page }) => {
  await openCreator(page);
  // Tylko postać: bez okna kreatora, które stoi po prawej.
  const picture = async () =>
    (await page.screenshot({ clip: { x: 200, y: 80, width: 500, height: 600 } })).toString(
      'base64',
    );
  let last = '';
  const settled = async () => {
    const previous = last;
    last = await picture();
    // Pusta scena jest jednolita, więc jej zrzut jest dużo mniejszy.
    return last.length > 50_000 && last === previous;
  };
  await expect.poll(settled, SLOW).toBe(true);

  const choices = [
    () => select(page, PL.hairstyle).selectOption('bun'),
    () => select(page, PL.gender).selectOption('male'),
    () => slider(page, PL.hue).fill('120'),
    () => button(page, PL.showBack).click(),
    // Prawy przycisk obraca kamerę podglądu, inaczej niż w grze.
    async () => {
      await page.mouse.move(450, 400);
      await page.mouse.down({ button: 'right' });
      await page.mouse.move(570, 400, { steps: 4 });
      await page.mouse.up({ button: 'right' });
    },
  ];
  for (const choose of choices) {
    const previous = last;
    await choose();
    await expect.poll(async () => (await settled()) && last !== previous, SLOW).toBe(true);
  }
});

/** Tab aż do elementu; elementy po drodze nie mogą zatrzymać fokusu. */
async function tabTo(page: Page, target: Locator) {
  for (let presses = 0; presses < 15; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab nie dochodzi do: ${target}`);
}

test('cały kreator działa z samej klawiatury', async ({ page }) => {
  const email = await openCreator(page);

  await tabTo(page, select(page, PL.gender));
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(select(page, PL.gender)).toHaveValue('male');

  await tabTo(page, select(page, PL.hairstyle));
  await page.keyboard.press('Space');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(select(page, PL.hairstyle)).toHaveValue('sideParted');

  await tabTo(page, slider(page, PL.hue));
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowRight');
  await expect(slider(page, PL.hue)).toHaveValue('1');
  await page.keyboard.press('ArrowLeft');
  await tabTo(page, slider(page, PL.saturation));
  await page.keyboard.press('End');
  await tabTo(page, slider(page, PL.brightness));
  await page.keyboard.press('End');
  await expect(swatch(page)).toHaveCSS('background-color', 'rgb(255, 0, 0)');

  await tabTo(page, button(page, PL.showBack));
  await page.keyboard.press('Space');
  await expect(button(page, PL.showFront)).toBeFocused();

  await tabTo(page, button(page, PL.submit));
  await page.keyboard.press('Enter');
  await expectGame(page, PL);
  expect(await savedAppearance(email)).toEqual({
    gender: 'male',
    hairstyle: 'sideParted',
    hairColor: '#ff0000',
  });
});

test('wygasła sesja przy zapisie prowadzi do logowania', async ({ page, context }) => {
  const email = await openCreator(page);
  await context.clearCookies();
  const response = page.waitForResponse('**/api/character');
  await button(page, PL.submit).click();
  expect((await response).status()).toBe(401);
  await expect(page).toHaveURL('/login', SLOW);
  await expect(page.getByRole('heading', { level: 1, name: PL.loginTitle })).toBeVisible();
  expect(await savedAppearance(email)).toBeNull();
});

test('postać stworzona w innej karcie zostaje, a ta karta przechodzi do gry', async ({ page }) => {
  const email = await openCreator(page);
  await chooseCurlyGreen(page);
  await createCharacter(page.request);
  const first = await savedAppearance(email);

  const response = page.waitForResponse('**/api/character');
  await button(page, PL.submit).click();
  expect((await response).status()).toBe(409);
  await expectGame(page, PL);
  expect(await savedAppearance(email)).toEqual(first);
});

test('zmiana języka zostawia wybór', async ({ page }) => {
  const email = await openCreator(page);
  await chooseCurlyGreen(page);
  await button(page, 'English').click();
  await expect(page.getByRole('heading', { level: 1, name: EN.title })).toBeVisible(SLOW);
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expectCurlyGreen(page, EN);

  await button(page, EN.submit).click();
  await expectGame(page, EN);
  expect(await savedAppearance(email)).toEqual(CURLY_GREEN);
});
