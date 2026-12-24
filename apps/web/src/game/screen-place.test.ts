import { describe, expect, it } from 'vitest';
import { placeMenu } from './screen-place';

/** Najmniejsze obsługiwane okno. */
const SCREEN = { width: 1280, height: 720 };
const MENU = { width: 320, height: 420 };
const MARGIN = 16;

const place = (x: number, y: number) => {
  const { x: left, y: top } = placeMenu({ x, y }, MENU, SCREEN);
  return { left, top, right: left + MENU.width, bottom: top + MENU.height };
};

describe('położenie menu pola', () => {
  it('na środku ekranu jest po prawej stronie pola, na jego wysokości', () => {
    const { left, top, bottom } = place(640, 360);
    expect(left).toBeGreaterThan(640);
    expect(top).toBeLessThanOrEqual(360);
    expect(bottom).toBeGreaterThanOrEqual(360);
  });

  it('gdy z prawej brakuje miejsca, przechodzi na lewą i nie zasłania pola', () => {
    expect(place(1100, 360).right).toBeLessThan(1100);
  });

  it.each([
    ['lewy górny', 0, 0],
    ['prawy górny', 1280, 0],
    ['lewy dolny', 0, 720],
    ['prawy dolny', 1280, 720],
    ['górna krawędź', 640, 0],
    ['dolna krawędź', 640, 720],
    ['poza ekranem z lewej', -500, 360],
    ['poza ekranem z prawej', 1900, 360],
    ['pod ekranem', 640, 2000],
    ['nad ekranem', 640, -2000],
  ])('%s: całe mieści się na ekranie z marginesem 16 px', (_name, x, y) => {
    const { left, top, right, bottom } = place(x, y);
    expect(left).toBeGreaterThanOrEqual(MARGIN);
    expect(top).toBeGreaterThanOrEqual(MARGIN);
    expect(right).toBeLessThanOrEqual(SCREEN.width - MARGIN);
    expect(bottom).toBeLessThanOrEqual(SCREEN.height - MARGIN);
  });

  describe('przy panelach HUD', () => {
    const FREE = { x: 280, y: 80 };

    it.each([
      [300, 0],
      [640, 100],
      [792, 360],
      [1000, 100],
      [1280, 720],
    ])('pole w %i, %i: menu nie zasłania paneli ani pola', (x, y) => {
      const menu = { width: 400, height: 500 };
      const { x: left, y: top } = placeMenu({ x, y }, menu, SCREEN, FREE);
      expect(left).toBeGreaterThanOrEqual(FREE.x + MARGIN);
      expect(top).toBeGreaterThanOrEqual(FREE.y + MARGIN);
      expect(left > x || left + menu.width < x).toBe(true);
    });

    it('za wysokie menu wchodzi pod pasek, ale zostaje na ekranie', () => {
      const { y } = placeMenu({ x: 640, y: 180 }, MENU, { width: 1280, height: 440 }, FREE);
      expect(y).toBe(MARGIN);
    });
  });
});
