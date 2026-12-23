/** Powtarzalny generator liczb: to samo ziarno daje ten sam ciąg. */
export type Random = {
  /** Liczba z zakresu [min, max). */
  between(min: number, max: number): number;
};

export function createRandom(seed: number): Random {
  // Mieszanie rozsuwa sąsiednie ziarna (0, 1, 2...), żeby warianty nie były podobne.
  let state = Math.imul(seed + 1, 0x9e3779b1) >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
  return { between: (min, max) => min + (max - min) * next() };
}
