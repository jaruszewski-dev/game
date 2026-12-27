import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ACTIONS, CROPS, OBSTACLES } from '@osada/game-data';
import { describe, expect, it } from 'vitest';
import type { NoticeCode } from '../game/farm-store';
import { messages } from './index';

/** Zamienia zagnieżdżone tłumaczenia na pary: klucz z kropkami, wartość. */
function flatten(node: unknown, path: string[] = []): [string, unknown][] {
  if (typeof node !== 'object' || node === null) return [[path.join('.'), node]];
  return Object.entries(node).flatMap(([key, value]) => flatten(value, [...path, key]));
}

const keysOf = (locale: 'pl' | 'en') =>
  flatten(messages[locale])
    .map(([key]) => key)
    .sort();

describe('kompletność tłumaczeń', () => {
  it('pl i en mają te same klucze', () => {
    expect(keysOf('pl')).not.toHaveLength(0);
    expect(keysOf('pl')).toEqual(keysOf('en'));
  });

  it.each(['pl', 'en'] as const)('%s: wartości to niepuste napisy', (locale) => {
    const invalid = flatten(messages[locale]).filter(
      ([, value]) => typeof value !== 'string' || value.trim() === '',
    );
    expect(invalid).toEqual([]);
  });

  it.each(['pl', 'en'] as const)('%s: każdy plik JSON jest zarejestrowany', (locale) => {
    const directory = join(import.meta.dirname, locale);
    const files = readdirSync(directory).filter((file) => file.endsWith('.json'));
    const expected = Object.fromEntries(
      files.map((file) => [
        file.replace(/\.json$/, ''),
        JSON.parse(readFileSync(join(directory, file), 'utf8')),
      ]),
    );
    expect(messages[locale]).toEqual(expected);
  });
});

describe('nazwy z game-data', () => {
  const nameKeys = [OBSTACLES, CROPS, ACTIONS].flatMap((definitions) =>
    Object.values(definitions).map(({ nameKey }) => nameKey),
  );

  it.each(['pl', 'en'] as const)('%s: każdy nameKey ma tłumaczenie', (locale) => {
    const keys = new Set(keysOf(locale));
    expect(nameKeys).not.toHaveLength(0);
    expect(nameKeys.filter((key) => !keys.has(key))).toEqual([]);
  });
});

describe('komunikaty o błędach', () => {
  /** `Record` wymusza komplet: nowy kod bez wpisu nie przejdzie sprawdzania typów. */
  const CODES: Record<NoticeCode, true> = {
    queueFull: true,
    tileBusy: true,
    tileLocked: true,
    tileBuiltOver: true,
    noObstacle: true,
    tileNotEmpty: true,
    noBed: true,
    bedOccupied: true,
    notGrown: true,
    noSeeds: true,
    notEnoughProducts: true,
    levelTooLow: true,
    notEnoughCoins: true,
    notEnoughEnergy: true,
    inventoryFull: true,
    actionNotFound: true,
    FARM_CHANGED: true,
    STALE_REVISION: true,
    INVALID_REQUEST: true,
    UNAUTHORIZED: true,
    PAYLOAD_TOO_LARGE: true,
    INTERNAL_ERROR: true,
    NETWORK: true,
  };
  const textsOf = (locale: 'pl' | 'en') =>
    new Map(flatten(messages[locale]).map(([key, value]) => [key, String(value)]));

  it.each(Object.keys(CODES))('%s ma zdanie po polsku i po angielsku', (code) => {
    const pl = textsOf('pl').get(`errors.${code}`);
    const en = textsOf('en').get(`errors.${code}`);
    for (const text of [pl, en]) {
      expect(text).toMatch(/\s/);
      expect(text).not.toContain(code);
    }
    expect(pl).not.toBe(en);
  });

  it('brak miejsca w ekwipunku: tekst mówi, że trzeba sprzedać plony albo siać', () => {
    const pl = textsOf('pl').get('errors.inventoryFull');
    expect(pl).toMatch(/sprzeda/i);
    expect(pl).toMatch(/siej|siać/i);
    const en = textsOf('en').get('errors.inventoryFull');
    expect(en).toMatch(/\bsell\b/i);
    expect(en).toMatch(/\b(sow|plant)\b/i);
  });
});
