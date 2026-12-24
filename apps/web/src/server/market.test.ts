import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFarmState, type FarmState } from '@osada/game-core';
import { describe, expect, it } from 'vitest';
import { MARKET_SEED } from '../../test/auth';
import { ConfigError } from '../auth/safe-error';
import { checkMarketSeed, quoteMarket } from './market';

// Wzór ceny z docs/specs/04-ekonomia.md, sekcja „Rynek”. Losowania i wydarzenia dla ziarna
// testowego są policzone niezależnie w packages/game-core/src/market.test.ts.
const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
/** Początek godziny rynku nr 500 000. */
const T0 = 1_800_000_000_000;
const LOCAL_URL = 'http://localhost:3000';
const PUBLIC_URL = 'https://osada.example';

const example = readFileSync(join(import.meta.dirname, '../../../../.env.example'), 'utf8');
const placeholder = /^MARKET_SEED=(.*)$/m.exec(example)?.[1] ?? '';

function errorOf(action: () => unknown): Error {
  try {
    action();
  } catch (error) {
    if (error instanceof Error) return error;
  }
  throw new Error('Oczekiwano błędu');
}

/** Błąd konfiguracji trafia do logów w całości, więc nawet fragment ziarna jest wyciekiem. */
function expectSafeConfigError(seed: string, url: string) {
  const error = errorOf(() => checkMarketSeed(seed, url));
  expect(error).toBeInstanceOf(ConfigError);
  expect(error.message).toContain('MARKET_SEED');
  const text = [error.message, error.stack, String(error.cause)].join('\n');
  for (let start = 0; start + 8 <= seed.length; start++) {
    expect(text).not.toContain(seed.slice(start, start + 8));
  }
}

describe('checkMarketSeed', () => {
  it('przyjmuje 32 znaki szesnastkowe pod każdym adresem', () => {
    expect(checkMarketSeed(MARKET_SEED, LOCAL_URL)).toBe(MARKET_SEED);
    expect(checkMarketSeed(MARKET_SEED, PUBLIC_URL)).toBe(MARKET_SEED);
  });

  it.each([
    ['puste', ''],
    ['za krótkie', 'deadbeefcafebabe0123456789abcde'],
    ['za długie', 'deadbeefcafebabe0123456789abcdef0'],
    ['ze znakiem spoza hex', 'deadbeefcafebabe0123456789abcdeg'],
    ['ze spacją na końcu', 'deadbeefcafebabe0123456789abcdef '],
  ])('odrzuca ziarno %s i go nie ujawnia', (_name, seed) => {
    expectSafeConfigError(seed, LOCAL_URL);
  });

  it.each([LOCAL_URL, 'http://127.0.0.1:3105'])('wartość z .env.example działa pod %s', (url) => {
    expect(checkMarketSeed(placeholder, url)).toBe(placeholder);
  });

  it.each([
    PUBLIC_URL,
    'http://192.168.0.10:3000',
    'https://localhost.osada.example',
    'https://osada.example/localhost',
    'https://localhost@osada.example',
  ])('wartość z .env.example nie działa pod %s', (url) => {
    expect(placeholder).not.toBe('');
    expectSafeConfigError(placeholder, url);
  });
});

describe('quoteMarket', () => {
  const quote = (serverTime: number, saturation: Partial<FarmState['saturation']> = {}) => {
    const state = createFarmState(T0);
    return quoteMarket(MARKET_SEED, {
      state: { ...state, saturation: { ...state.saturation, ...saturation } },
      farmId: 'farma',
      revision: 3,
      serverTime,
    });
  };

  it('podaje cenę, kierunek i mnożnik każdej uprawy oraz czas zmiany', () => {
    // Godzina 500 015; ceny godzinę wcześniej: 27, 57, 32, 32.
    expect(quote(T0 + 15 * HOUR)).toEqual({
      nextChangeAt: T0 + 16 * HOUR,
      crops: {
        grain: { price: 27, trend: 0, factor: 26_600 },
        potato: { price: 23, trend: -1, factor: 16_590 },
        carrot: { price: 25, trend: -1, factor: 13_800 },
        tomato: { price: 47, trend: 1, factor: 20_900 },
      },
    });
  });

  it('nasycenie gracza obniża cenę, ale nie zmienia kierunku ani mnożnika', () => {
    const now = T0 + 15 * HOUR;

    const { crops } = quote(now, {
      grain: { units: 3, recoverFrom: now },
      tomato: { units: 8, recoverFrom: now },
    });

    // 20 × (1,33 − 0,15) i 45 × (1,045 − 0,4)
    expect(crops.grain).toEqual({ price: 24, trend: 0, factor: 26_600 });
    expect(crops.tomato).toEqual({ price: 29, trend: 1, factor: 20_900 });
    expect(crops.potato.price).toBe(23);
  });

  it('nasycenie liczy się na czas odczytu', () => {
    const now = T0 + 15 * HOUR + 20 * MINUTE;

    const { crops } = quote(now, { tomato: { units: 8, recoverFrom: now - 20 * MINUTE } });

    // Po 20 minutach zostaje 6 sztuk: 45 × (1,045 − 0,3)
    expect(crops.tomato.price).toBe(34);
  });

  it('nowa godzina zaczyna się dokładnie w chwili zmiany', () => {
    const last = quote(T0 + HOUR - 1);
    expect(last.nextChangeAt).toBe(T0 + HOUR);
    expect(last.crops.grain).toMatchObject({ price: 22, factor: 22_300 });

    const first = quote(T0 + HOUR);
    expect(first.nextChangeAt).toBe(T0 + 2 * HOUR);
    expect(first.crops.grain).toEqual({ price: 19, trend: -1, factor: 18_500 });
  });
});
