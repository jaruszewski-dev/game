/** Zastępuje `next/headers` poza serwerem Next: `vi.mock('next/headers', () => import(...))`. */
let current = new Headers();
let written: { name: string; value: string }[] = [];

/** Ustawia nagłówki „bieżącego żądania” i czyści zapisane ciasteczka. */
export function setRequestHeaders(init: HeadersInit = {}): void {
  current = new Headers(init);
  written = [];
}

export const writtenCookies = () => written;

function requestCookies() {
  return (current.get('cookie') ?? '')
    .split('; ')
    .filter(Boolean)
    .map((pair) => {
      const separator = pair.indexOf('=');
      return {
        name: pair.slice(0, separator),
        value: decodeURIComponent(pair.slice(separator + 1)),
      };
    });
}

export const headers = async () => current;

export const cookies = async () => ({
  get: (name: string) => requestCookies().find((cookie) => cookie.name === name),
  getAll: requestCookies,
  has: (name: string) => requestCookies().some((cookie) => cookie.name === name),
  set: (name: string, value: string) => {
    written.push({ name, value });
  },
});
