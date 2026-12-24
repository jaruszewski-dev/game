type Point = { x: number; y: number };
type Size = { width: number; height: number };

/** Odstęp od krawędzi ekranu: czapa śniegu wystaje poza okno. */
const MARGIN = 16;
/** Od środka pola do menu, żeby było widać pole i postać obok niego. */
const GAP = 72;

const clamp = (value: number, max: number) => Math.max(MARGIN, Math.min(value, max - MARGIN));

/** Lewy górny róg menu obok punktu: po prawej, a gdy brakuje miejsca, po lewej. */
export function placeMenu(anchor: Point, menu: Size, screen: Size): Point {
  const right = anchor.x + GAP;
  const fitsRight = right + menu.width <= screen.width - MARGIN;
  return {
    x: clamp(fitsRight ? right : anchor.x - GAP - menu.width, screen.width - menu.width),
    y: clamp(anchor.y - menu.height / 2, screen.height - menu.height),
  };
}
