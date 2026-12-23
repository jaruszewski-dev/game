import { randomUUID } from 'node:crypto';
import { type APIRequestContext, expect } from '@playwright/test';

export const PASSWORD = 'zimowa-osada-1';

/**
 * Zakłada konto przez API, bez formularza. Ciasteczko sesji zostaje w podanym kontekście:
 * dla przeglądarki użyj `page.request`.
 */
export async function registerPlayer(request: APIRequestContext) {
  const email = `${randomUUID()}@example.com`;
  const response = await request.post('/api/auth/sign-up/email', {
    data: { name: '', email, password: PASSWORD },
  });
  expect(response.status()).toBe(200);
  return { email, password: PASSWORD };
}
