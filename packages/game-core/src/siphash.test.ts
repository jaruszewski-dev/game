import { describe, expect, it } from 'vitest';
import { sipHash } from './siphash';

const KEY = '000102030405060708090a0b0c0d0e0f';

describe('sipHash', () => {
  it('daje wynik oficjalnego wektora SipHash-2-4 dla wiadomości 00..0f', () => {
    expect(sipHash(KEY, 0x0706050403020100n, 0x0f0e0d0c0b0a0908n)).toBe(0x3f2acc7f57c29bdbn);
  });

  it('zależy od klucza i od obu części wiadomości', () => {
    const results = [
      sipHash(KEY, 1n, 2n),
      sipHash(KEY, 2n, 1n),
      sipHash(KEY, 1n, 3n),
      sipHash(KEY, 3n, 2n),
      sipHash('100102030405060708090a0b0c0d0e0f', 1n, 2n),
      sipHash('000102030405060708090a0b0c0d0e1f', 1n, 2n),
    ];
    expect(new Set(results).size).toBe(results.length);
  });

  it.each([
    ['pusty', ''],
    ['za krótki', KEY.slice(1)],
    ['za długi', `${KEY}0`],
    ['ze znakiem spoza hex', `${KEY.slice(1)}g`],
    ['z przedrostkiem 0x', `0x${KEY.slice(2)}`],
  ])('odrzuca klucz: %s', (_name, key) => {
    expect(() => sipHash(key, 0n, 0n)).toThrow();
  });
});
