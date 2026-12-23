import { describe, expect, it } from 'vitest';
import { DEFAULT_LOCALE, isLocale, LOCALE_COOKIE, LOCALES, resolveLocale } from './locale';

describe('stałe języków', () => {
  it('gra ma języki pl i en, a zapasowym jest en', () => {
    expect([...LOCALES].sort()).toEqual(['en', 'pl']);
    expect(DEFAULT_LOCALE).toBe('en');
    expect(LOCALE_COOKIE).toBe('locale');
  });
});

describe('isLocale', () => {
  it.each(['pl', 'en'])('przyjmuje "%s"', (value) => {
    expect(isLocale(value)).toBe(true);
  });

  it.each(['de', 'PL', 'pl-PL', '', 'toString', undefined, null, 0, ['pl'], {}])(
    'odrzuca %j',
    (value) => {
      expect(isLocale(value)).toBe(false);
    },
  );
});

describe('resolveLocale: ciasteczko', () => {
  it.each([
    { cookie: 'pl', header: 'en-US,en;q=0.9', expected: 'pl' },
    { cookie: 'en', header: 'pl-PL,pl;q=0.9', expected: 'en' },
    { cookie: 'pl', header: null, expected: 'pl' },
  ])('"$cookie" wygrywa z nagłówkiem $header', ({ cookie, header, expected }) => {
    expect(resolveLocale(cookie, header)).toBe(expected);
  });

  it.each(['de', '', 'pl-PL', 'toString'])('niepoprawne "%s" ustępuje nagłówkowi', (cookie) => {
    expect(resolveLocale(cookie, 'pl')).toBe('pl');
    expect(resolveLocale(cookie, 'en')).toBe('en');
  });

  it('niepoprawne bez nagłówka daje en', () => {
    expect(resolveLocale('de', null)).toBe('en');
  });
});

describe('resolveLocale: Accept-Language', () => {
  it.each([
    { name: 'typowa polska przeglądarka', header: 'pl-PL,pl;q=0.9,en;q=0.8', expected: 'pl' },
    { name: 'typowa angielska przeglądarka', header: 'en-US,en;q=0.9,pl;q=0.8', expected: 'en' },
    { name: 'o wyborze decyduje q, nie kolejność', header: 'en;q=0.5,pl;q=0.9', expected: 'pl' },
    { name: 'brak q oznacza 1', header: 'en;q=0.9,pl', expected: 'pl' },
    { name: 'równe q: pierwszy pl', header: 'pl;q=0.8,en;q=0.8', expected: 'pl' },
    { name: 'równe q: pierwszy en', header: 'en;q=0.8,pl;q=0.8', expected: 'en' },
    { name: 'nieobsługiwany język jest pomijany', header: 'de,pl;q=0.5', expected: 'pl' },
    { name: 'gwiazdka jest pomijana', header: '*,pl;q=0.5', expected: 'pl' },
    { name: 'wielkość liter bez znaczenia', header: 'PL-pl', expected: 'pl' },
    { name: 'spacje wokół separatorów', header: 'en ; q=0.5 , pl ; q=0.9', expected: 'pl' },
    { name: 'q=0 wyklucza język', header: 'pl;q=0,en', expected: 'en' },
    { name: 'q=0 wyklucza jedyny język', header: 'pl;q=0', expected: 'en' },
    { name: 'wpis z błędnym q odpada', header: 'en;q=abc,pl;q=0.1', expected: 'pl' },
    { name: 'dłuższy człon to inny język', header: 'plx,en;q=0.5', expected: 'en' },
  ] as const)('$name: "$header"', ({ header, expected }) => {
    expect(resolveLocale(undefined, header)).toBe(expected);
  });

  it.each(['de', 'de-DE,fr;q=0.8', '*', '', ',', ';q=1', null])('%j daje en', (header) => {
    expect(resolveLocale(undefined, header)).toBe('en');
  });
});
