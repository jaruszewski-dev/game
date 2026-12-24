import { inspect } from 'node:util';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { BASE_URL, MARKET_SEED, setAuthEnv } from '../../test/auth';

beforeEach(() => {
  setAuthEnv();
  // Konfiguracja jest sprawdzana raz na moduł.
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const loadRoutes = async () => ({
  market: (await import('../app/api/market/route')).GET,
  farm: (await import('../app/api/farm/route')).GET,
});

it.each([
  ['brak', undefined],
  ['puste', ''],
  ['uszkodzone', 'deadbeefcafebabe0123456789abcdeg'],
])('ziarno rynku: %s daje 500 i czytelny błąd w logu, bez wartości', async (_name, seed) => {
  vi.stubEnv('MARKET_SEED', seed);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const routes = await loadRoutes();

  // Każda trasa z sesją, żeby brak ziarna wyszedł od razu, a nie przy pierwszej sprzedaży.
  for (const [path, get] of Object.entries(routes)) {
    log.mockClear();
    const response = await get(new Request(`${BASE_URL}/api/${path}`));

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ code: 'INTERNAL_ERROR' });
    const output = inspect(log.mock.calls, { depth: 10 });
    expect(output).toContain('MARKET_SEED');
    if (seed) expect(output).not.toContain(seed.slice(0, 8));
  }
});

it('poprawne ziarno przepuszcza do sprawdzenia sesji', async () => {
  vi.stubEnv('MARKET_SEED', MARKET_SEED);
  const { market } = await loadRoutes();

  expect((await market(new Request(`${BASE_URL}/api/market`))).status).toBe(401);
});
