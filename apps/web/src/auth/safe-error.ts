/** Błąd konfiguracji serwera. Treść piszemy sami, bez sekretów, więc może trafić do logów. */
export class ConfigError extends Error {
  override name = 'ConfigError';
}

/** Pola błędu Postgresa bez danych z wiersza; `detail` i `message` potrafią zawierać e-mail. */
const SAFE_FIELDS = ['code', 'constraint', 'table', 'column', 'status'] as const;

function describe(error: unknown): string {
  if (!(error instanceof Error)) return typeof error;
  const fields = SAFE_FIELDS.flatMap((field) => {
    const value: unknown = Reflect.get(error, field);
    return typeof value === 'string' || typeof value === 'number' ? `${field}=${value}` : [];
  });
  const own = [error.name, ...fields].join(' ');
  return error.cause === undefined ? own : `${own} <- ${describe(error.cause)}`;
}

/** Same ramki stosu: przed nimi stoi treść błędu, a w niej bywają parametry zapytania. */
function framesOf(error: unknown): string {
  if (!(error instanceof Error) || !error.stack) return '';
  const start = error.stack.indexOf(error.message);
  return start < 0 ? '' : error.stack.slice(start + error.message.length);
}

/**
 * Kopia błędu bezpieczna dla logów. Drizzle wpisuje do treści parametry zapytania (e-maile, skróty
 * haseł, tokeny), więc treść odpada, a zostają nazwa, kod, więzy i miejsce w kodzie.
 */
export function toSafeError(error: unknown): Error {
  if (error instanceof ConfigError) return error;
  const safe = new Error(describe(error));
  safe.stack = `Error: ${safe.message}${framesOf(error)}`;
  return safe;
}

/** Wykonuje `action`, a jej błąd zamienia na bezpieczny, bo nieobsłużone błędy wypisuje Next. */
export async function withSafeErrors<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch (error) {
    throw toSafeError(error);
  }
}

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** Log dla Better Auth: z argumentów zostają tylko oczyszczone błędy. */
export function logSafely(level: LogLevel, message: unknown, ...args: unknown[]): void {
  // Pierwszym argumentem bywa sam błąd albo jego treść.
  const text =
    typeof message === 'string'
      ? message.replace(/(Failed query|params):[\s\S]*/, '$1').replace(/\S+@\S+/g, '[e-mail]')
      : '';
  const errors = [message, ...args].filter((value) => value instanceof Error).map(toSafeError);
  console[level](`[Better Auth] ${text}`, ...errors);
}
