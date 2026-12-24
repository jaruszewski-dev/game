import { describe, expect, it } from 'vitest';
import { parseRateLimit } from './rate-limit';

const env = (max?: string, window?: string) => ({
  AUTH_RATE_LIMIT_MAX: max,
  AUTH_RATE_LIMIT_WINDOW_SECONDS: window,
});

describe('parseRateLimit', () => {
  it('bez zmiennych daje 10 prób na 60 s', () => {
    expect(parseRateLimit({})).toEqual({ max: 10, window: 60 });
  });

  it('czyta obie zmienne', () => {
    expect(parseRateLimit(env('1000', '1'))).toEqual({ max: 1000, window: 1 });
  });

  it('brak jednej zmiennej nie zmienia drugiej', () => {
    expect(parseRateLimit(env('5'))).toEqual({ max: 5, window: 60 });
    expect(parseRateLimit(env(undefined, '5'))).toEqual({ max: 10, window: 5 });
  });

  it.each(['0', '-1', '1.5', 'abc', '10 prób', '1e3', 'Infinity', 'NaN', ''])(
    'odrzuca "%s" i wskazuje zmienną',
    (value) => {
      expect(() => parseRateLimit(env(value, '60'))).toThrow('AUTH_RATE_LIMIT_MAX');
      expect(() => parseRateLimit(env('10', value))).toThrow('AUTH_RATE_LIMIT_WINDOW_SECONDS');
    },
  );
});
