import { ConfigError } from './safe-error';

const MIN_LENGTH = 32;
/** Wartość z .env.example. Repo jest publiczne, więc każdy może nią podpisać sesję. */
const PUBLIC_PLACEHOLDER = 'local-development-only-not-a-real-secret';
const LOCAL_HOSTS = ['localhost', '127.0.0.1'];

/** Czy gra działa lokalnie, więc wolno użyć publicznych wartości z .env.example. */
export function isLocalUrl(baseURL: string): boolean {
  if (!URL.canParse(baseURL)) throw new ConfigError('BETTER_AUTH_URL nie jest poprawnym adresem');
  return LOCAL_HOSTS.includes(new URL(baseURL).hostname);
}

/** Zwraca sekret albo rzuca błąd, który nie zawiera jego wartości. */
export function checkSecret(secret: string, baseURL: string): string {
  if (secret.length < MIN_LENGTH) {
    throw new ConfigError(`BETTER_AUTH_SECRET musi mieć co najmniej ${MIN_LENGTH} znaki`);
  }
  const isLocal = isLocalUrl(baseURL);
  if (secret === PUBLIC_PLACEHOLDER && !isLocal) {
    throw new ConfigError(
      'BETTER_AUTH_SECRET z .env.example działa tylko lokalnie: wygeneruj własny',
    );
  }
  return secret;
}
