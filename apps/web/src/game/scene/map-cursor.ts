import { DRAG_THRESHOLD } from './tile-pointer';

/** Klatki łapki w kolejności zaciskania. */
const FRAMES = ['open', 'half', 'closed'] as const;
export type MittenFrame = (typeof FRAMES)[number];

/** Zamiast numeru klatki: zwykły kursor. */
const NONE = -1;
const CLOSED = FRAMES.length - 1;
/** Czas jednej klatki w ms. */
const STEP = 70;

type ScreenPoint = { x: number; y: number };

/**
 * Łapka w trakcie przesuwania mapy: zaciska się za progiem kliknięcia, a po puszczeniu otwiera.
 * `show` dostaje kolejne klatki, a `null` przywraca zwykły kursor.
 */
export function createMapCursor(show: (frame: MittenFrame | null) => void, animated: boolean) {
  let pressed: ScreenPoint | null = null;
  let current = NONE;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const set = (frame: number) => {
    clearTimeout(timer);
    if (frame === current) return;
    current = frame;
    show(FRAMES[frame] ?? null);
  };

  /** Od razu robi pierwszy krok do podanej klatki, a następne co `STEP`. */
  const play = (target: number) => {
    set(animated ? current + Math.sign(target - current) : target);
    if (current !== target) timer = setTimeout(play, STEP, target);
  };

  return {
    press(point: ScreenPoint) {
      set(NONE);
      pressed = point;
    },
    move({ x, y }: ScreenPoint) {
      if (!pressed || current !== NONE) return;
      if (Math.hypot(x - pressed.x, y - pressed.y) > DRAG_THRESHOLD) play(CLOSED);
    },
    release() {
      if (!pressed) return;
      pressed = null;
      play(NONE);
    },
    /** Przerwanie: zwykły kursor wraca bez animacji. */
    reset() {
      pressed = null;
      set(NONE);
    },
  };
}
