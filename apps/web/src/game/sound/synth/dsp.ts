import type { Random } from '../../models/random';

/** Próbki jednego kanału. */
export type Channel = Float32Array<ArrayBuffer>;

export const TURN = Math.PI * 2;

export const silence = (seconds: number, rate: number): Channel =>
  new Float32Array(Math.round(seconds * rate));

/** Gładkie przejście od 0 do 1. */
export const ease = (t: number) => {
  const share = Math.min(Math.max(t, 0), 1);
  return share * share * (3 - 2 * share);
};

type Hit = { at: number; gain: number };

/** Uderzone ciało: cichnący ton. `bend` to ile razy wyższy jest na samym początku. */
export function strike(
  out: Channel,
  rate: number,
  { at, gain, freq, decay, bend = 1 }: Hit & { freq: number; decay: number; bend?: number },
): void {
  const start = Math.round(at * rate);
  const end = Math.min(out.length, start + Math.round(decay * 7 * rate));
  let phase = 0;
  for (let i = Math.max(start, 0); i < end; i++) {
    const t = (i - start) / rate;
    phase += (TURN * freq * (1 + (bend - 1) * Math.exp(-t / 0.018))) / rate;
    // Początek trwa 1 ms, żeby nie trzasnął.
    out[i] = (out[i] ?? 0) + Math.sin(phase) * gain * Math.min(t / 0.001, 1) * Math.exp(-t / decay);
  }
}

/**
 * Szum w paśmie wokół `freq`; częstotliwość i głośność zależą od czasu od początku (0 do 1).
 * Filtr zmiennych stanu w postaci TPT: stabilny także przy szybkich zmianach.
 */
export function noise(
  out: Channel,
  rate: number,
  random: Random,
  {
    at,
    length,
    freq,
    gain,
    width = 1,
  }: {
    at: number;
    length: number;
    freq: (t: number) => number;
    gain: (t: number) => number;
    /** Szerokość pasma: im więcej, tym mniej słychać wysokość dźwięku. */
    width?: number;
  },
): void {
  const start = Math.round(at * rate);
  const count = Math.round(length * rate);
  let [low, band] = [0, 0];
  for (let n = 0; n < count && start + n < out.length; n++) {
    const t = n / count;
    const g = Math.tan((Math.PI * Math.min(freq(t), rate * 0.45)) / rate);
    const high = (random.between(-1, 1) - (width + g) * band - low) / (1 + g * (g + width));
    const middle = g * high + band;
    const bottom = g * middle + low;
    band = g * high + middle;
    low = g * middle + bottom;
    const i = start + n;
    out[i] = (out[i] ?? 0) + middle * width * gain(t);
  }
}

/** Wiele krótkich ziaren szumu: źdźbła, grudki, ziarna. */
export function grains(
  out: Channel,
  rate: number,
  random: Random,
  {
    from,
    to,
    count,
    freq: [lowest, highest],
    gain,
    size = 0.004,
  }: {
    from: number;
    to: number;
    count: number;
    freq: readonly [number, number];
    gain: number;
    size?: number;
  },
): void {
  for (let n = 0; n < count; n++) {
    // Średnia dwóch losowań: najgęściej w środku.
    const at = (random.between(from, to) + random.between(from, to)) / 2;
    const freq = random.between(lowest, highest);
    const loudness = gain * random.between(0.25, 1);
    noise(out, rate, random, {
      at,
      length: size * random.between(3, 6),
      width: 0.5,
      freq: () => freq,
      gain: (t) => loudness * Math.min(t * 12, 1) * Math.exp(-t * 5) * (1 - t),
    });
  }
}

export const peakOf = (channels: readonly Channel[]): number => {
  let peak = 0;
  for (const channel of channels) {
    for (const sample of channel) peak = Math.max(peak, Math.abs(sample));
  }
  return peak;
};

/** Skaluje w miejscu, tak żeby najwyższa próbka miała wartość `peak`. */
export function normalize(channels: readonly Channel[], peak: number): void {
  const scale = peak / peakOf(channels);
  for (const channel of channels) {
    for (let i = 0; i < channel.length; i++) channel[i] = (channel[i] ?? 0) * scale;
  }
}

/** Wycisza same krańce, żeby początek i koniec nie trzasnęły. */
export function fadeEdges(channel: Channel, rate: number): void {
  const fadeIn = Math.round(0.0005 * rate);
  const fadeOut = Math.round(0.02 * rate);
  const last = channel.length - 1;
  for (let i = 0; i <= last; i++) {
    channel[i] = (channel[i] ?? 0) * Math.min(i / fadeIn, (last - i) / fadeOut, 1);
  }
}
