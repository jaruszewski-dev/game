import { describe, expect, it } from 'vitest';
import { hexToHsv, hsvToHex, pointToHueSaturation } from './color';

describe('hsvToHex', () => {
  it.each([
    ['czerwony', 0, 1, 1, '#ff0000'],
    ['żółty', 60, 1, 1, '#ffff00'],
    ['zielony', 120, 1, 1, '#00ff00'],
    ['turkusowy', 180, 1, 1, '#00ffff'],
    ['niebieski', 240, 1, 1, '#0000ff'],
    ['purpurowy', 300, 1, 1, '#ff00ff'],
    ['odcień tuż za czerwonym', 12, 1, 1, '#ff3300'],
    ['odcień tuż przed czerwonym', 348, 1, 1, '#ff0033'],
    ['biały', 210, 0, 1, '#ffffff'],
    ['szary', 210, 0, 0.2, '#333333'],
    ['czarny mimo nasycenia', 210, 1, 0, '#000000'],
  ])('%s', (_, h, s, v, hex) => {
    expect(hsvToHex({ h, s, v })).toBe(hex);
  });
});

describe('hexToHsv', () => {
  it.each(['#4080c0', '#4080C0'])('rozkłada %s', (hex) => {
    const { h, s, v } = hexToHsv(hex);
    expect(h).toBeCloseTo(210);
    expect(s).toBeCloseTo(2 / 3);
    expect(v).toBeCloseTo(192 / 255);
  });

  it.each([
    ['#000000', 0],
    ['#333333', 0.2],
    ['#ffffff', 1],
  ])('%s nie ma nasycenia, a odcień jest liczbą', (hex, brightness) => {
    const { h, s, v } = hexToHsv(hex);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThan(360);
    expect(s).toBe(0);
    expect(v).toBeCloseTo(brightness);
  });

  it('tam i z powrotem daje ten sam kolor', () => {
    const channels = [0, 1, 51, 127, 128, 254, 255].map((n) => n.toString(16).padStart(2, '0'));
    const all = channels.flatMap((r) =>
      channels.flatMap((g) => channels.map((b) => `#${r}${g}${b}`)),
    );
    expect(all.map((hex) => hsvToHex(hexToHsv(hex)))).toEqual(all);
  });
});

/** Punkt liczony od środka koła, `y` rośnie w dół jak na ekranie. */
describe('pointToHueSaturation', () => {
  it('środek nie ma nasycenia, a odcień jest liczbą', () => {
    const { h, s } = pointToHueSaturation(0, 0, 100);
    expect(s).toBe(0);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThan(360);
  });

  it.each([
    ['góra', 0, -100, 0],
    ['prawo', 100, 0, 90],
    ['dół', 0, 100, 180],
    ['lewo', -100, 0, 270],
  ])('brzeg, %s: pełne nasycenie, odcień zgodnie z zegarem', (_, x, y, hue) => {
    const { h, s } = pointToHueSaturation(x, y, 100);
    expect(h).toBeCloseTo(hue);
    expect(s).toBeCloseTo(1);
  });

  it('w połowie promienia ma połowę nasycenia', () => {
    expect(pointToHueSaturation(30, 40, 100).s).toBeCloseTo(0.5);
  });

  it('poza kołem zostaje na brzegu w tym samym kierunku', () => {
    const { h, s } = pointToHueSaturation(500, 0, 100);
    expect(h).toBeCloseTo(90);
    expect(s).toBe(1);
  });

  it('tuż na lewo od góry odcień jest bliski 360, nie ujemny', () => {
    expect(pointToHueSaturation(-1, -100, 100).h).toBeCloseTo(359.427, 2);
  });
});
