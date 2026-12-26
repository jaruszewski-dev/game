import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { PALETTE } from '../../game/scene/palette';
import { sceneColors } from './scene-colors';

const css = readFileSync(join(import.meta.dirname, '../../app/globals.css'), 'utf8');
const uiCss = readFileSync(join(import.meta.dirname, 'ui.css'), 'utf8');
const scene = sceneColors as Record<string, string>;

/** Kolory motywu po podstawieniu palety sceny. */
const colors = Object.fromEntries(
  [...css.matchAll(/--color-([\w-]+): (?:(#[0-9a-f]{6})|var\((--scene-[\w-]+)\));/g)].map(
    ([, name, hex, sceneName]) => [name, hex ?? scene[sceneName ?? '']],
  ),
);

type Rgb = [number, number, number];

function rgb(name: string): Rgb {
  const hex = colors[name];
  if (!hex) throw new Error(`Brak koloru ${name}`);
  return [1, 3, 5].map((start) => Number.parseInt(hex.slice(start, start + 2), 16)) as Rgb;
}

const lighten = (color: Rgb, alpha: number) =>
  color.map((channel) => channel + (255 - channel) * alpha) as Rgb;

function luminance(color: Rgb) {
  const [r, g, b] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as Rgb;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb) {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

describe('kontrast tekstu WCAG AA', () => {
  it.each([
    ['cream', 'red'],
    ['cream', 'red-light'],
    ['cream', 'navy'],
    ['cream', 'navy-light'],
    ['cream', 'ink'],
    ['ink', 'mustard'],
    ['ink', 'mustard-light'],
    ['ink', 'cream'],
    ['ink', 'cream-deep'],
    ['ink', 'cream-light'],
    ['ink', 'snow-shade'],
    ['ink-soft', 'cream'],
    ['ink-soft', 'cream-light'],
    ['ink-soft', 'snow-shade'],
    ['red-dark', 'cream'],
    ['red-dark', 'cream-light'],
    ['red', 'cream'],
    ['cream', 'navy-dark'],
    ['red-dark', 'snow-shade'],
  ])('%s na %s', (text, background) => {
    expect(contrast(rgb(text), rgb(background))).toBeGreaterThanOrEqual(4.5);
  });

  it('kremowy napis jest czytelny także pod połyskiem i promieniami', () => {
    const plate = lighten(lighten(rgb('red'), 0.08), 0.06);
    expect(contrast(rgb('cream'), plate)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('jedno źródło kolorów', () => {
  it('motyw używa tylko istniejących kolorów palety sceny', () => {
    const used = [...css.matchAll(/var\((--scene-[\w-]+)\)/g)].map(([, name]) => name ?? '');
    expect(used).not.toHaveLength(0);
    expect(used.filter((name) => !(name in scene))).toEqual([]);
    expect(scene['--scene-sky-glow']).toBe(PALETTE.skyGlow);
  });

  it('style komponentów nie mają własnych kolorów ani nieznanych zmiennych', () => {
    expect(uiCss.match(/#[0-9a-f]{3,8}\b/gi)).toBeNull();
    const used = [...uiCss.matchAll(/var\(--color-([\w-]+)\)/g)].map(([, name]) => name ?? '');
    expect(used.filter((name) => !(name in colors))).toEqual([]);
  });
});
