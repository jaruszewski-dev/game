const u64 = (value: bigint): bigint => BigInt.asUintN(64, value);
const rotl = (value: bigint, bits: bigint): bigint =>
  u64((value << bits) | (value >> (64n - bits)));

/** Osiem bajtów klucza od znaku `start`, w kolejności little-endian. */
const keyPart = (key: string, start: number): bigint => {
  const bytes = key.slice(start, start + 16).match(/../g) ?? [];
  return BigInt(`0x${bytes.reverse().join('')}`);
};

/**
 * SipHash-2-4 dla wiadomości z dwóch 64-bitowych słów. Funkcja z kluczem, więc z widocznych cen
 * nie da się odtworzyć ziarna, jak przy zwykłym generatorze. `key` to 32 znaki szesnastkowe.
 */
export const sipHash = (key: string, m0: bigint, m1: bigint): bigint => {
  // Bez klucza w treści błędu: to sekret serwera.
  if (!/^[0-9a-f]{32}$/i.test(key)) throw new Error('Klucz musi mieć 32 znaki szesnastkowe');
  const k0 = keyPart(key, 0);
  const k1 = keyPart(key, 16);
  let v0 = k0 ^ 0x736f6d6570736575n;
  let v1 = k1 ^ 0x646f72616e646f6dn;
  let v2 = k0 ^ 0x6c7967656e657261n;
  let v3 = k1 ^ 0x7465646279746573n;

  const mix = (rounds: number) => {
    for (let round = 0; round < rounds; round++) {
      v0 = u64(v0 + v1);
      v1 = rotl(v1, 13n) ^ v0;
      v0 = rotl(v0, 32n);
      v2 = u64(v2 + v3);
      v3 = rotl(v3, 16n) ^ v2;
      v0 = u64(v0 + v3);
      v3 = rotl(v3, 21n) ^ v0;
      v2 = u64(v2 + v1);
      v1 = rotl(v1, 17n) ^ v2;
      v2 = rotl(v2, 32n);
    }
  };

  // Ostatnie słowo to długość wiadomości (16 bajtów) w najstarszym bajcie.
  for (const word of [u64(m0), u64(m1), 16n << 56n]) {
    v3 ^= word;
    mix(2);
    v0 ^= word;
  }
  v2 ^= 0xffn;
  mix(4);
  return v0 ^ v1 ^ v2 ^ v3;
};
