/** Kolor w zapisie odcień (stopnie, od 0 do 360), nasycenie i jasność (od 0 do 1). */
export type Hsv = { h: number; s: number; v: number };

export function hsvToHex({ h, s, v }: Hsv): string {
  const channel = (n: number) => {
    const k = (n + h / 60) % 6;
    const value = v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(5)}${channel(3)}${channel(1)}`;
}

/** Przyjmuje `#rrggbb`. Szarość nie ma odcienia, więc dostaje 0. */
export function hexToHsv(hex: string): Hsv {
  const channel = (start: number) => Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  const [r, g, b] = [channel(1), channel(3), channel(5)];
  const v = Math.max(r, g, b);
  const range = v - Math.min(r, g, b);
  if (range === 0) return { h: 0, s: 0, v };

  let sextant = 4 + (r - g) / range;
  if (v === r) sextant = ((g - b) / range + 6) % 6;
  else if (v === g) sextant = 2 + (b - r) / range;
  return { h: sextant * 60, s: range / v, v };
}

/** Punkt koła liczony od środka: 0 stopni u góry, dalej zgodnie z zegarem. */
export function pointToHueSaturation(x: number, y: number, radius: number): Omit<Hsv, 'v'> {
  return {
    h: ((Math.atan2(x, -y) * 180) / Math.PI + 360) % 360,
    s: Math.min(Math.hypot(x, y) / radius, 1),
  };
}
