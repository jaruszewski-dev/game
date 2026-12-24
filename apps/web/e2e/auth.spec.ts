import { randomUUID } from 'node:crypto';
import { expect, type Locator, type Page, test } from '@playwright/test';
import { createCharacter, PASSWORD, registerPlayer } from './player';

// Po zalogowaniu rusza scena 3D, a programowy WebGL w CI rysuje wolno.
const SLOW = { timeout: 60_000 };
test.describe.configure({ timeout: 180_000 });
test.use({ contextOptions: { reducedMotion: 'reduce' }, locale: 'pl-PL' });

const PL = {
  browserLocale: 'pl-PL',
  lang: 'pl',
  loginTitle: 'Logowanie',
  logIn: 'Zaloguj się',
  registerTitle: 'Nowe konto',
  register: 'Załóż konto',
  logOut: 'Wyloguj się',
  enter: 'Wejdź do gry',
  email: 'Adres e-mail',
  password: 'Hasło',
  invalidCredentials: 'Adres lub hasło się nie zgadza. Sprawdź je i spróbuj jeszcze raz.',
  emailTaken: 'Ten adres ma już konto w osadzie.',
  invalidEmail: 'Podaj poprawny adres, np. ty@przyklad.pl.',
  passwordTooShort: 'Hasło musi mieć co najmniej 8 znaków.',
};
type Texts = typeof PL;

const EN: Texts = {
  browserLocale: 'en-US',
  lang: 'en',
  loginTitle: 'Log in',
  logIn: 'Log in',
  registerTitle: 'New account',
  register: 'Create account',
  logOut: 'Log out',
  enter: 'Enter the game',
  email: 'E-mail address',
  password: 'Password',
  invalidCredentials: 'The address or password does not match. Check them and try again.',
  emailTaken: 'This address already has an account in the settlement.',
  invalidEmail: 'Enter a valid address, e.g. you@example.com.',
  passwordTooShort: 'The password must have at least 8 characters.',
};

const newEmail = () => `${randomUUID()}@example.com`;
// Strona główna ma przyciski wejścia dwa razy: na górze i na dole.
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).first();
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true }).first();
const field = (page: Page, name: string) => page.getByLabel(name, { exact: true });
const alertIn = (page: Page) => page.getByRole('main').getByRole('alert');

async function submitForm(page: Page, t: Texts, submit: string, email: string, password: string) {
  await field(page, t.email).fill(email);
  await field(page, t.password).fill(password);
  await button(page, submit).click();
}

async function expectGame(page: Page, t: Texts) {
  await expect(page).toHaveURL('/game', SLOW);
  await expect(button(page, t.logOut)).toBeVisible(SLOW);
  await expect(page.locator('html')).toHaveAttribute('lang', t.lang);
}

/** Nowe konto trafia do kreatora; te testy go pomijają i wchodzą do gry. */
async function expectNewPlayer(page: Page, t: Texts) {
  await expect(page).toHaveURL('/character', SLOW);
  await expect(page.locator('html')).toHaveAttribute('lang', t.lang);
  await createCharacter(page.request);
  await page.goto('/game');
  await expectGame(page, t);
}

async function expectLoginScreen(page: Page, t: Texts) {
  await expect(page).toHaveURL('/login', SLOW);
  await expect(page.getByRole('heading', { level: 1, name: t.loginTitle })).toBeVisible();
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(button(page, t.logOut)).toHaveCount(0);
}

async function expectLoggedOutHome(page: Page, t: Texts) {
  await expect(page).toHaveURL('/', SLOW);
  await expect(link(page, t.logIn)).toBeVisible(SLOW);
}

for (const t of [PL, EN]) {
  test.describe(`język ${t.lang}`, () => {
    test.use({ locale: t.browserLocale });

    test('gracz zakłada konto, wylogowuje się i loguje', async ({ page, context }) => {
      const email = newEmail();
      await page.goto('/');
      await link(page, t.register).click();
      await expect(page.getByRole('heading', { level: 1, name: t.registerTitle })).toBeVisible();
      await submitForm(page, t, t.register, email, PASSWORD);
      await expectNewPlayer(page, t);
      const session = (await context.cookies()).find(({ name }) => name.includes('session_token'));
      expect(session?.httpOnly).toBe(true);

      await button(page, t.logOut).click();
      await expectLoggedOutHome(page, t);
      await page.goto('/game');
      await expectLoginScreen(page, t);

      await submitForm(page, t, t.logIn, email, PASSWORD);
      await expectGame(page, t);
    });

    test('złe hasło i nieznany adres dają ten sam komunikat', async ({ page, request }) => {
      const { email } = await registerPlayer(request);

      const messages: string[] = [];
      for (const address of [email, newEmail()]) {
        await page.goto('/login');
        await submitForm(page, t, t.logIn, address, 'zupelnie-inne-haslo');
        await expect(alertIn(page)).toContainText(t.invalidCredentials);
        messages.push(await alertIn(page).innerText());
        await expect(field(page, t.email)).toHaveValue(address);
        await expect(page).toHaveURL('/login');
      }
      expect(messages[1]).toBe(messages[0]);
    });

    test('rejestracja wyjaśnia błędy pól', async ({ page, request }) => {
      const { email: takenEmail } = await registerPlayer(request);

      await page.goto('/register');
      const cases = [
        { email: takenEmail, password: PASSWORD, label: t.email, message: t.emailTaken },
        { email: 'to-nie-adres', password: PASSWORD, label: t.email, message: t.invalidEmail },
        { email: newEmail(), password: '1234567', label: t.password, message: t.passwordTooShort },
      ];
      for (const { email, password, label, message } of cases) {
        await submitForm(page, t, t.register, email, password);
        await expect(alertIn(page)).toHaveText(message);
        await expect(field(page, label)).toHaveAttribute('aria-invalid', 'true');
        await expect(page).toHaveURL('/register');
      }
    });
  });
}

test('strony gry bez sesji prowadzą do logowania', async ({ page }) => {
  await page.goto('/game');
  await expectLoginScreen(page, PL);
});

test('zalogowany gracz nie widzi logowania ani rejestracji', async ({ page }) => {
  await registerPlayer(page.request);
  for (const path of ['/login', '/register']) {
    await page.goto(path);
    await expectGame(page, PL);
  }
});

test('język zmieniony po zalogowaniu wraca w nowej przeglądarce', async ({ page, browser }) => {
  const { email } = await registerPlayer(page.request);
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('lang', 'pl');
  await button(page, 'English').click();
  await expect(link(page, EN.enter)).toBeVisible();

  const context = await browser.newContext({ locale: PL.browserLocale });
  const freshPage = await context.newPage();
  await freshPage.goto('/login');
  await submitForm(freshPage, PL, PL.logIn, email, PASSWORD);
  await expectGame(freshPage, EN);
  await context.close();
});

test('nowe konto dostaje język wybrany przed rejestracją', async ({ page, browser }) => {
  const email = newEmail();
  await page.goto('/register');
  await button(page, 'English').click();
  await expect(page.getByRole('heading', { level: 1, name: EN.registerTitle })).toBeVisible();
  await submitForm(page, EN, EN.register, email, PASSWORD);
  await expectNewPlayer(page, EN);

  const context = await browser.newContext({ locale: PL.browserLocale });
  const freshPage = await context.newPage();
  await freshPage.goto('/login');
  await submitForm(freshPage, PL, PL.logIn, email, PASSWORD);
  await expectGame(freshPage, EN);
  await context.close();
});

test('wstecz po wylogowaniu nie pokazuje gry', async ({ page }) => {
  await registerPlayer(page.request);
  await page.goto('/game');
  await expectGame(page, PL);
  await page.goto('/');
  await button(page, PL.logOut).click();
  await expectLoggedOutHome(page, PL);

  await page.goBack();
  await expectLoginScreen(page, PL);
});

test('żądania z obcej strony są odrzucane', async ({ page, request }) => {
  const headers = { origin: 'https://obca-strona.example' };
  const { email } = await registerPlayer(page.request);

  const signUp = await request.post('/api/auth/sign-up/email', {
    headers,
    data: { name: '', email: newEmail(), password: PASSWORD },
  });
  expect(signUp.status()).toBe(403);
  const signIn = await request.post('/api/auth/sign-in/email', {
    headers,
    data: { email, password: PASSWORD },
  });
  expect(signIn.status()).toBe(403);
  expect((await request.storageState()).cookies).toEqual([]);

  const signOut = await page.request.post('/api/auth/sign-out', { headers, data: {} });
  expect(signOut.status()).toBe(403);
  await page.goto('/');
  await expect(link(page, PL.enter)).toBeVisible();
});

/** Tab aż do elementu; przyciski po drodze nie mogą zatrzymać fokusu. */
async function tabTo(page: Page, target: Locator) {
  await expect(target).toBeVisible(SLOW);
  for (let presses = 0; presses < 15; presses++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error(`Tab nie dochodzi do: ${target}`);
}

test('konto da się założyć, opuścić i otworzyć samą klawiaturą', async ({ page }) => {
  const email = newEmail();
  await page.goto('/');
  await tabTo(page, link(page, PL.register));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/register');
  await tabTo(page, field(page, PL.email));
  await page.keyboard.type(email);
  await tabTo(page, field(page, PL.password));
  await page.keyboard.type(PASSWORD);
  await page.keyboard.press('Enter');
  await expectNewPlayer(page, PL);

  await tabTo(page, button(page, PL.logOut));
  await page.keyboard.press('Enter');
  await expectLoggedOutHome(page, PL);

  await tabTo(page, link(page, PL.logIn));
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL('/login');
  await tabTo(page, field(page, PL.email));
  await page.keyboard.type(email);
  await tabTo(page, field(page, PL.password));
  await page.keyboard.type(PASSWORD);
  await tabTo(page, button(page, PL.logIn));
  await page.keyboard.press('Space');
  await expectGame(page, PL);
});
