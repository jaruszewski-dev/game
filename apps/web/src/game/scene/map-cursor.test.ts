import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMapCursor, type MittenFrame } from './map-cursor';

const PRESS = { x: 400, y: 300 };
/** Tyle trwa jeden krok animacji w zaakceptowanym podglądzie. */
const STEP = 70;

/** Co widać: `null` to zwykły kursor. */
let shown: MittenFrame | null;
/** Kolejne zmiany tego, co widać, bez powtórzeń. */
let changes: (MittenFrame | null)[];

const show = (frame: MittenFrame | null) => {
  if (frame !== shown) changes.push(frame);
  shown = frame;
};

beforeEach(() => {
  vi.useFakeTimers();
  shown = null;
  changes = [];
});

afterEach(() => {
  vi.useRealTimers();
});

const by = (x: number, y = 0) => ({ x: PRESS.x + x, y: PRESS.y + y });

function dragging(animated = true) {
  const cursor = createMapCursor(show, animated);
  cursor.press(PRESS);
  cursor.move(by(20));
  return cursor;
}

function closed(animated = true) {
  const cursor = dragging(animated);
  vi.advanceTimersByTime(1000);
  expect(shown).toBe('closed');
  changes = [];
  return cursor;
}

describe('próg przesuwania', () => {
  it.each([
    [4, 0],
    [0, -4],
    [2, 3],
  ])('drgnięcie o (%d, %d) px przy kliknięciu nie pokazuje łapki', (x, y) => {
    const cursor = createMapCursor(show, true);
    cursor.press(PRESS);
    cursor.move(by(x, y));
    vi.advanceTimersByTime(1000);
    cursor.release();
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual([]);
  });

  it.each([
    [5, 0],
    [0, -5],
    [3, 3],
  ])('ruch o (%d, %d) px od razu pokazuje otwartą łapkę', (x, y) => {
    const cursor = createMapCursor(show, true);
    cursor.press(PRESS);
    cursor.move(by(x, y));
    expect(changes).toEqual(['open']);
  });

  it('liczy odległość od naciśnięcia, a nie od poprzedniego ruchu', () => {
    const cursor = createMapCursor(show, true);
    cursor.press(PRESS);
    cursor.move(by(3));
    expect(shown).toBeNull();
    cursor.move(by(6));
    expect(shown).toBe('open');
  });

  it('ruch bez wciśniętego przycisku nie pokazuje łapki', () => {
    const cursor = createMapCursor(show, true);
    cursor.move(by(50));
    cursor.press(PRESS);
    cursor.release();
    cursor.move(by(80));
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual([]);
  });
});

describe('zaciskanie', () => {
  it('ma trzy kroki i zostaje zaciśnięta', () => {
    dragging();
    vi.advanceTimersByTime(STEP - 1);
    expect(changes).toEqual(['open']);
    vi.advanceTimersByTime(1);
    expect(changes).toEqual(['open', 'half']);
    vi.advanceTimersByTime(STEP);
    expect(changes).toEqual(['open', 'half', 'closed']);
    vi.advanceTimersByTime(10_000);
    expect(changes).toEqual(['open', 'half', 'closed']);
  });

  it('dalszy ruch nie zaczyna zaciskania od nowa', () => {
    const cursor = dragging();
    for (let step = 1; step <= 2 * STEP; step++) {
      cursor.move(by(20 + step));
      vi.advanceTimersByTime(1);
    }
    expect(changes).toEqual(['open', 'half', 'closed']);
  });

  it('powrót w miejsce naciśnięcia nie chowa łapki', () => {
    const cursor = closed();
    cursor.move(PRESS);
    vi.advanceTimersByTime(1000);
    expect(shown).toBe('closed');
  });
});

describe('puszczenie', () => {
  it('otwiera łapkę i przywraca zwykły kursor', () => {
    closed().release();
    expect(changes).toEqual(['half']);
    vi.advanceTimersByTime(STEP);
    expect(changes).toEqual(['half', 'open']);
    vi.advanceTimersByTime(STEP);
    expect(changes).toEqual(['half', 'open', null]);
    vi.advanceTimersByTime(1000);
    expect(shown).toBeNull();
  });

  it.each([0, STEP])('po %d ms zaciskania nie kończy go i chowa łapkę', (elapsed) => {
    const cursor = dragging();
    vi.advanceTimersByTime(elapsed);
    cursor.release();
    vi.advanceTimersByTime(2 * STEP);
    expect(shown).toBeNull();
    vi.advanceTimersByTime(1000);
    expect(shown).toBeNull();
    expect(changes).not.toContain('closed');
  });

  it('powtórzone nie zaczyna otwierania od nowa', () => {
    const cursor = closed();
    cursor.release();
    vi.advanceTimersByTime(STEP);
    cursor.release();
    vi.advanceTimersByTime(STEP);
    expect(changes).toEqual(['half', 'open', null]);
  });

  it('ruch w trakcie otwierania nie zaciska łapki', () => {
    const cursor = closed();
    cursor.release();
    cursor.move(by(90));
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual(['half', 'open', null]);
  });
});

describe('naciśnięcie w trakcie otwierania', () => {
  it('od razu chowa łapkę, więc szybkie kliknięcie jej nie pokazuje', () => {
    const cursor = closed();
    cursor.release();
    cursor.press(by(20));
    expect(shown).toBeNull();
    changes = [];
    cursor.release();
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual([]);
  });

  it('pozwala zacząć nowe przesuwanie, z progiem od nowego miejsca', () => {
    const cursor = closed();
    cursor.release();
    cursor.press(by(20));
    changes = [];
    cursor.move(by(23));
    expect(changes).toEqual([]);
    cursor.move(by(40));
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual(['open', 'half', 'closed']);
  });
});

describe('przerwanie', () => {
  it.each([
    ['zaciskania', () => dragging()],
    ['przesuwania', () => closed()],
    [
      'otwierania',
      () => {
        const cursor = closed();
        cursor.release();
        return cursor;
      },
    ],
  ])('w trakcie %s od razu przywraca zwykły kursor na dobre', (_, start) => {
    const cursor = start();
    cursor.reset();
    expect(shown).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
    changes = [];
    cursor.move(by(90));
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual([]);
  });
});

describe('ograniczone animacje', () => {
  it('łapka jest od razu zaciśnięta i od razu znika', () => {
    const cursor = dragging(false);
    expect(changes).toEqual(['closed']);
    vi.advanceTimersByTime(1000);
    cursor.release();
    expect(changes).toEqual(['closed', null]);
    vi.advanceTimersByTime(1000);
    expect(changes).toEqual(['closed', null]);
  });

  it('kliknięcie nadal nie pokazuje łapki', () => {
    const cursor = createMapCursor(show, false);
    cursor.press(PRESS);
    cursor.move(by(4));
    cursor.release();
    expect(changes).toEqual([]);
  });
});
