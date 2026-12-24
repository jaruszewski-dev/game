import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestClock } from './clock';

const HOUR = 60 * 60 * 1000;

afterEach(() => vi.unstubAllEnvs());

const read = (offset?: string) =>
  requestClock(
    new Request('http://localhost:3000/api/farm', {
      headers: offset === undefined ? {} : { 'x-test-clock-offset-ms': offset },
    }),
  )();

/** Czas z zegara mieści się między odczytami przed i po, przesuniętymi o `offset`. */
function expectShift(offset: number, header?: string) {
  const before = Date.now();
  const now = read(header);
  expect(Number.isInteger(now)).toBe(true);
  expect(now).toBeGreaterThanOrEqual(before + offset);
  expect(now).toBeLessThanOrEqual(Date.now() + offset);
}

describe('requestClock bez flagi testowej', () => {
  it.each([undefined, '', '0', 'true'])('DEV_PREVIEW=%s: nagłówek nie działa', (flag) => {
    vi.stubEnv('DEV_PREVIEW', flag);
    expectShift(0, String(HOUR));
    expectShift(0, 'abc');
  });

  it.each(['development', 'test', 'production'])('NODE_ENV=%s nie włącza nagłówka', (env) => {
    vi.stubEnv('DEV_PREVIEW', undefined);
    vi.stubEnv('NODE_ENV', env);
    expectShift(0, String(HOUR));
  });
});

describe('requestClock z flagą testową', () => {
  it('przesuwa czas o wartość nagłówka, także w wersji produkcyjnej', () => {
    vi.stubEnv('DEV_PREVIEW', '1');
    vi.stubEnv('NODE_ENV', 'production');
    expectShift(HOUR, String(HOUR));
    expectShift(0, '0');
  });

  it('bez nagłówka zwraca prawdziwy czas', () => {
    vi.stubEnv('DEV_PREVIEW', '1');
    expectShift(0);
  });

  it.each(['-1', '1.5', 'abc', '', 'NaN', 'Infinity'])('nagłówek "%s" to błąd', (offset) => {
    vi.stubEnv('DEV_PREVIEW', '1');
    expect(() => read(offset)).toThrow();
  });
});
