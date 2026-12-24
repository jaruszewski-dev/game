import type { TilePosition } from '@osada/game-data';
import { type RefObject, useLayoutEffect } from 'react';

type ScreenPoint = { x: number; y: number };

/** Punkt nad środkiem pola na ekranie; `null`, gdy jest za kamerą. */
type Project = (tile: TilePosition, height: number) => ScreenPoint | null;

/**
 * Łączy elementy HTML z polami w scenie 3D. Leżą poza `Canvas`, bo ten ma osobne drzewo Reacta,
 * bez tłumaczeń. Bez three, żeby biblioteka 3D wczytywała się dopiero ze sceną.
 */
export type ScreenAnchors = {
  /** Scena podaje, jak liczyć położenie, a `null`, gdy znika. */
  connect(project: Project | null): void;
  /** Ustawia wszystkie elementy od nowa. */
  update(): void;
  /** Woła funkcję od razu, a potem w każdej klatce. Zwraca funkcję, która ją usuwa. */
  add(onUpdate: (project: Project) => void): () => void;
};

export function createScreenAnchors(): ScreenAnchors {
  const listeners = new Set<(project: Project) => void>();
  let current: Project | null = null;
  const update = () => {
    if (current) for (const listener of listeners) listener(current);
  };

  return {
    connect(project) {
      current = project;
      update();
    },
    update,
    add(listener) {
      listeners.add(listener);
      if (current) listener(current);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Ustawia element HTML względem punktu; `null`, gdy punkt jest za kamerą. */
export type Place = (element: HTMLElement, point: ScreenPoint | null) => void;

/**
 * Trzyma element przy polu. Pierwszy raz ustawia go przed pokazaniem, bez czekania na klatkę.
 * `place` musi być stałą funkcją.
 */
export function useScreenAnchor(
  element: RefObject<HTMLElement | null>,
  anchors: ScreenAnchors,
  { x, y }: TilePosition,
  height: number,
  place: Place,
): void {
  useLayoutEffect(
    () =>
      anchors.add((project) => {
        if (element.current) place(element.current, project({ x, y }, height));
      }),
    [element, anchors, x, y, height, place],
  );
}
