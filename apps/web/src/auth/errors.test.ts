import { describe, expect, it } from 'vitest';
import { messages } from '../messages';
import { authErrorKey } from './errors';

const cases = [
  // Limiter odpowiada samym statusem, bez kodu.
  { status: 429, code: undefined, key: 'rateLimited' },
  { status: 401, code: 'INVALID_EMAIL_OR_PASSWORD', key: 'invalidCredentials' },
  { status: 422, code: 'USER_ALREADY_EXISTS', key: 'emailTaken' },
  { status: 422, code: 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL', key: 'emailTaken' },
  { status: 400, code: 'INVALID_EMAIL', key: 'invalidEmail' },
  // Rejestracja zgłasza zły adres błędem schematu, a nie INVALID_EMAIL.
  { status: 400, code: 'VALIDATION_ERROR', key: 'invalidEmail' },
  { status: 400, code: 'PASSWORD_TOO_SHORT', key: 'passwordTooShort' },
  { status: 400, code: 'PASSWORD_TOO_LONG', key: 'passwordTooLong' },
  { status: 500, code: undefined, key: 'unknown' },
  { status: 403, code: 'INVALID_ORIGIN', key: 'unknown' },
  { status: 400, code: 'toString', key: 'unknown' },
] as const;

describe('authErrorKey', () => {
  it.each(cases)('$status $code daje $key', ({ status, code, key }) => {
    expect(authErrorKey(status, code)).toBe(key);
  });

  it('status 429 wygrywa z kodem', () => {
    expect(authErrorKey(429, 'INVALID_EMAIL_OR_PASSWORD')).toBe('rateLimited');
  });

  it.each(['pl', 'en'] as const)('%s: każdy klucz ma tłumaczenie', (locale) => {
    const translated = JSON.stringify(messages[locale].auth);
    for (const { key } of cases) expect(translated).toContain(`"${key}":`);
  });
});
