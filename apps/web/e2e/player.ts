import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect } from '@playwright/test';

export const PASSWORD = 'zimowa-osada-1';

/**
 * Zakłada konto bez postaci przez API, bez formularza. Ciasteczko sesji zostaje w podanym
 * kontekście: dla przeglądarki użyj `page.request`. Konto dostaje podany język, bo żądania API
 * nie wysyłają języka przeglądarki.
 */
export async function registerAccount(request: APIRequestContext, locale: 'pl' | 'en' = 'pl') {
  const email = `${randomUUID()}@example.com`;
  const response = await request.post('/api/auth/sign-up/email', {
    headers: { 'accept-language': locale },
    data: { name: '', email, password: PASSWORD },
  });
  expect(response.status()).toBe(200);
  return { email, password: PASSWORD };
}

/** Tworzy domyślną postać zalogowanemu graczowi, z pominięciem kreatora. */
export async function createCharacter(request: APIRequestContext) {
  const response = await request.post('/api/character', {
    data: { gender: 'female', hairstyle: 'braids', hairColor: '#a4532a' },
  });
  expect(response.status()).toBe(204);
}

/** Konto z postacią: strony gry otwierają się od razu. */
export async function registerPlayer(request: APIRequestContext, locale: 'pl' | 'en' = 'pl') {
  const account = await registerAccount(request, locale);
  await createCharacter(request);
  return account;
}
