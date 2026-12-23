import { ConfigError } from './safe-error';

export type RateLimit = {
  /** Liczba prób w oknie, osobno dla każdego adresu IP i ścieżki. */
  max: number;
  /** Długość okna w sekundach. */
  window: number;
};

type Env = Record<string, string | undefined>;

function positiveInteger(env: Env, name: string, fallback: number): number {
  const value = env[name];
  if (value === undefined) return fallback;
  if (!/^[1-9]\d*$/.test(value)) {
    throw new ConfigError(`${name} musi być dodatnią liczbą całkowitą, a jest "${value}"`);
  }
  return Number(value);
}

export function parseRateLimit(env: Env): RateLimit {
  return {
    max: positiveInteger(env, 'AUTH_RATE_LIMIT_MAX', 10),
    window: positiveInteger(env, 'AUTH_RATE_LIMIT_WINDOW_SECONDS', 60),
  };
}
