const KEY_BY_CODE = new Map([
  ['INVALID_EMAIL_OR_PASSWORD', 'invalidCredentials'],
  ['USER_ALREADY_EXISTS', 'emailTaken'],
  ['USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL', 'emailTaken'],
  ['INVALID_EMAIL', 'invalidEmail'],
  // Tak rejestracja zgłasza zły adres. Hasło sprawdza przed nią sam formularz.
  ['VALIDATION_ERROR', 'invalidEmail'],
  ['PASSWORD_TOO_SHORT', 'passwordTooShort'],
  ['PASSWORD_TOO_LONG', 'passwordTooLong'],
] as const);

type CodeWithKey = Parameters<(typeof KEY_BY_CODE)['get']>[0];
export type AuthErrorKey =
  NonNullable<ReturnType<(typeof KEY_BY_CODE)['get']>> | 'rateLimited' | 'unknown';

/** Klucz tłumaczenia w `auth.errors` dla odpowiedzi z `/api/auth`. */
export function authErrorKey(status: number, code: string | undefined): AuthErrorKey {
  // Limiter nie podaje kodu.
  if (status === 429) return 'rateLimited';
  return KEY_BY_CODE.get(code as CodeWithKey) ?? 'unknown';
}
