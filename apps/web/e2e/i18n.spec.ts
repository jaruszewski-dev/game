import { expect, test } from '@playwright/test';

const defaults = [
  { browserLocale: 'pl-PL', lang: 'pl', active: 'Polski', inactive: 'English' },
  { browserLocale: 'en-US', lang: 'en', active: 'English', inactive: 'Polski' },
  { browserLocale: 'de-DE', lang: 'en', active: 'English', inactive: 'Polski' },
];

for (const { browserLocale, lang, active, inactive } of defaults) {
  test.describe(`przeglądarka ${browserLocale}`, () => {
    test.use({ locale: browserLocale });

    test(`domyślny język to ${lang}`, async ({ page }) => {
      await page.goto('/');

      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      await expect(page.getByRole('button', { name: active })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.getByRole('button', { name: inactive })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
    });
  });
}

const switches = [
  { browserLocale: 'en-US', from: 'en', to: 'pl', button: 'Polski' },
  { browserLocale: 'pl-PL', from: 'pl', to: 'en', button: 'English' },
];

for (const { browserLocale, from, to, button } of switches) {
  test.describe(`przełączanie ${from} -> ${to}`, () => {
    test.use({ locale: browserLocale });

    test('zachowuje URL i wybór po przeładowaniu', async ({ page }) => {
      const errors: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      page.on('pageerror', (error) => errors.push(error.message));

      await page.goto('/?widok=farma');
      const url = page.url();
      const html = page.locator('html');
      await expect(html).toHaveAttribute('lang', from);

      await page.getByRole('button', { name: button }).click();

      await expect(html).toHaveAttribute('lang', to);
      await expect(page.getByRole('button', { name: button })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      expect(page.url()).toBe(url);

      await page.reload();

      await expect(html).toHaveAttribute('lang', to);
      expect(page.url()).toBe(url);
      expect(errors).toEqual([]);
    });
  });
}
