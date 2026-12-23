import { type AuthErrorKey, authErrorKey } from './errors';

type AuthAction = 'sign-up/email' | 'sign-in/email' | 'sign-out';

/** Woła `/api/auth`. Zwraca klucz błędu albo `undefined`, gdy się udało. */
export async function postAuth(
  action: AuthAction,
  body: Record<string, string> = {},
): Promise<AuthErrorKey | undefined> {
  try {
    const response = await fetch(`/api/auth/${action}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (response.ok) return undefined;
    const { code } = await response.json().catch(() => ({}));
    return authErrorKey(response.status, code);
  } catch {
    return 'unknown';
  }
}

/**
 * Pełne przeładowanie, bo zmieniła się sesja i być może język całej strony.
 * Obietnica się nie kończy, więc formularz zostaje zablokowany aż do przejścia.
 */
export function leaveTo(path: string): Promise<never> {
  window.location.replace(path);
  return new Promise(() => {});
}
