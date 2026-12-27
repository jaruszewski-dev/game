import { createFarmState } from '@osada/game-core';
import type { TilePosition } from '@osada/game-data';
import type { ThreeEvent } from '@react-three/fiber';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createTilePointer } from './tile-pointer';

type Screen = readonly [x: number, y: number];
type Ground = readonly [x: number, z: number];

const AREAS = createFarmState(0).unlockedAreas;
const PRESS: Screen = [400, 300];
const TILE: Ground = [4.3, 20.8];

const onHover = vi.fn<(tile: TilePosition | null) => void>();
const onSelect = vi.fn<(tile: TilePosition | null) => void>();
let pointer: ReturnType<typeof createTilePointer>;
let pressedAt: Screen;

beforeEach(() => {
  onHover.mockReset();
  onSelect.mockReset();
  pointer = createTilePointer({ unlockedAreas: () => AREAS, onHover, onSelect });
  pressedAt = PRESS;
});

/** Zdarzenie jak z r3f: `delta` to odległość od miejsca naciśnięcia, bez drogi pomiędzy. */
function eventAt<E extends PointerEvent | MouseEvent>(
  [clientX, clientY]: Screen,
  [x, z]: Ground,
  buttons: number,
) {
  const position = { clientX, clientY, offsetX: clientX, offsetY: clientY };
  const native = { ...position, button: 0, buttons, pointerId: 1, pointerType: 'mouse' };
  return {
    ...native,
    nativeEvent: native,
    point: { x, y: 0.1, z },
    delta: Math.hypot(clientX - pressedAt[0], clientY - pressedAt[1]),
    stopPropagation: () => {},
  } as unknown as ThreeEvent<E>;
}

function press(at: Screen = PRESS, ground: Ground = TILE) {
  pressedAt = at;
  pointer.onPointerDown(eventAt<PointerEvent>(at, ground, 1));
}
const drag = (to: Screen, ground: Ground = TILE) =>
  pointer.onPointerMove(eventAt<PointerEvent>(to, ground, 1));
const release = (at: Screen, ground: Ground = TILE) =>
  pointer.onClick(eventAt<MouseEvent>(at, ground, 0));
const hover = (ground: Ground, at: Screen = PRESS) =>
  pointer.onPointerMove(eventAt<PointerEvent>(at, ground, 0));

describe('wybór pola', () => {
  it('kliknięcie wybiera pole pod kursorem', () => {
    press();
    release(PRESS);
    expect(onSelect.mock.calls).toEqual([[{ x: 4, y: 21 }]]);
  });

  it('kliknięcie poza mapą czyści wybór', () => {
    for (const ground of [
      [-0.6, 5],
      [23.6, 5],
      [5, -0.6],
      [5, 23.6],
    ] as const) {
      press(PRESS, ground);
      release(PRESS, ground);
    }
    expect(onSelect.mock.calls).toEqual([[null], [null], [null], [null]]);
  });

  it('ostatnie pole mapy, (23, 23), da się wybrać aż po krawędź', () => {
    press(PRESS, [23.4, 23.4]);
    release(PRESS, [23.4, 23.4]);
    expect(onSelect.mock.calls).toEqual([[{ x: 23, y: 23 }]]);
  });

  it('drgnięcie ręki do 4 px to nadal kliknięcie', () => {
    press();
    drag([402, 300]);
    drag([404, 300]);
    release([404, 300]);
    expect(onSelect).toHaveBeenCalledOnce();
  });

  it('przeciągnięcie kamery o ponad 4 px nie wybiera', () => {
    press();
    drag([405, 300]);
    release([405, 300]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('odległość liczy się po skosie', () => {
    press();
    drag([403, 303]);
    release([403, 303]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('szybkie przeciągnięcie bez zdarzeń ruchu nie wybiera', () => {
    press();
    release([460, 300]);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('przeciągnięcie tam i z powrotem nie wybiera', () => {
    press();
    drag([460, 340]);
    drag([401, 300]);
    release(PRESS);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('powolne przeciąganie liczy się od miejsca naciśnięcia', () => {
    press();
    for (let step = 1; step <= 10; step++) drag([400 + step, 300]);
    for (let step = 9; step >= 0; step--) drag([400 + step, 300]);
    release(PRESS);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('po przeciągnięciu następne kliknięcie znów wybiera', () => {
    press();
    drag([500, 300]);
    release([500, 300]);
    // Ruch bez wciśniętego przycisku nie jest przeciąganiem.
    hover([10, 10], [200, 200]);
    press([200, 200], [10, 10]);
    release([200, 200], [10, 10]);
    expect(onSelect.mock.calls).toEqual([[{ x: 10, y: 10 }]]);
  });
});

describe('podświetlenie pod kursorem', () => {
  it('zgłasza pole tylko wtedy, gdy się zmienia', () => {
    hover([3.1, 4.2]);
    hover([2.8, 3.9]);
    hover([3.6, 4]);
    expect(onHover.mock.calls).toEqual([[{ x: 3, y: 4 }], [{ x: 4, y: 4 }]]);
  });

  it('znika poza mapą i po zejściu kursora z terenu', () => {
    hover([23.4, 3]);
    hover([23.6, 3]);
    expect(onHover).toHaveBeenLastCalledWith(null);
    hover([3, 3]);
    pointer.onPointerOut(eventAt<PointerEvent>(PRESS, [3, 3], 0));
    expect(onHover).toHaveBeenLastCalledWith(null);
  });

  it('znika na czas przeciągania kamery i potem wraca', () => {
    hover([3, 3]);
    press(PRESS, [3, 3]);
    drag([440, 300], [3, 3]);
    drag([480, 300], [5, 3]);
    expect(onHover).toHaveBeenLastCalledWith(null);
    release([480, 300], [3, 3]);
    hover([3, 3], [481, 300]);
    expect(onHover).toHaveBeenLastCalledWith({ x: 3, y: 3 });
  });
});

describe('grządka zasłaniająca pola za sobą', () => {
  const BED = { x: 7, y: 20 };
  // Kamera na południu, nisko: promień leci na północ i opada 1 na 3.
  const ray = { direction: { x: 0, y: -1, z: -3 } };
  const hoverRay = (ground: Ground) =>
    pointer.onPointerMove({
      ...eventAt<PointerEvent>(PRESS, ground, 0),
      point: { x: ground[0], y: 0, z: ground[1] },
      ray,
    } as unknown as ThreeEvent<PointerEvent>);

  beforeEach(() => {
    pointer = createTilePointer({
      unlockedAreas: () => AREAS,
      hasBed: ({ x, y }) => x === BED.x && y === BED.y,
      onHover,
      onSelect,
    });
  });

  it('kursor na wierzchu grządki wskazuje ją, a nie pole za nią', () => {
    // Środek wierzchu (wysokość 0,25) leży na promieniu do ziemi 0,75 dalej.
    hoverRay([7, 19.25]);
    expect(onHover).toHaveBeenLastCalledWith(BED);
  });

  it('kursor na przedniej ściance też wskazuje grządkę', () => {
    hoverRay([7, 20.1]);
    expect(onHover).toHaveBeenLastCalledWith(BED);
  });

  it('pola przed grządką i za jej cieniem zostają sobą', () => {
    hoverRay([7, 20.7]);
    expect(onHover).toHaveBeenLastCalledWith({ x: 7, y: 21 });
    hoverRay([7, 18.6]);
    expect(onHover).toHaveBeenLastCalledWith({ x: 7, y: 19 });
  });
});

describe('pola domku i pickupa', () => {
  const TAKEN: readonly Ground[] = [
    [0, 15],
    [2.4, 17.4],
    [-0.4, 16],
    [0, 19],
    [1.4, 21.4],
  ];
  const NEIGHBOURS: readonly Ground[] = [
    [3, 16],
    [0, 14],
    [1, 18],
    [2, 20],
    [0, 22],
  ];

  it('kliknięcie nic nie robi: nie wybiera pola ani nie czyści wyboru', () => {
    for (const ground of TAKEN) {
      press(PRESS, ground);
      release(PRESS, ground);
    }
    expect(onSelect).not.toHaveBeenCalled();
  });

  it('kursor nad nimi niczego nie podświetla', () => {
    for (const ground of TAKEN) hover(ground);
    expect(onHover.mock.calls.filter(([tile]) => tile !== null)).toEqual([]);
  });

  it('podświetlenie sąsiedniego pola znika po wejściu na budynek i wraca po zejściu', () => {
    hover([3, 16]);
    hover([2, 16]);
    hover([3, 16]);
    expect(onHover.mock.calls).toEqual([[{ x: 3, y: 16 }], [null], [{ x: 3, y: 16 }]]);
  });

  it('sąsiednie pola działają jak zwykle', () => {
    for (const ground of NEIGHBOURS) {
      hover(ground);
      press(PRESS, ground);
      release(PRESS, ground);
    }
    const tiles = NEIGHBOURS.map(([x, y]) => [{ x, y }]);
    expect(onHover.mock.calls).toEqual(tiles);
    expect(onSelect.mock.calls).toEqual(tiles);
  });
});
