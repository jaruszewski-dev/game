import type { ObstacleId } from '@osada/game-data';
import { type BufferGeometry, type Material, MeshLambertMaterial } from 'three';
import {
  createBush,
  createDeadTree,
  createLargeTree,
  createSmallTree,
  createTallGrass,
} from './vegetation';

export type ModelId = ObstacleId;

/** Jedna część to jedno wywołanie rysowania na wariant, niezależnie od liczby egzemplarzy. */
export type ModelPart = { geometry: BufferGeometry; material: Material };

/**
 * Wspólny interfejs modeli. Model stoi na środku kafelka: punkt (0, 0, 0) to ziemia, Y w górę,
 * jednostka to bok kafelka. Mieści się w kole o średnicy 1, więc można go dowolnie obracać.
 *
 * Podmiana na `.glb`: `load` wczytuje plik i zwraca części z jego siatek
 * (geometrie z zastosowaną macierzą siatki). Reszta gry się nie zmienia.
 */
export type ModelSource = {
  /** Warianty mają numery od 0 do `variants - 1`. */
  variants: number;
  load(variant: number): Promise<readonly ModelPart[]>;
};

const VARIANTS = 4;

/** Wspólny dla wszystkich modeli z kodu: kolory siedzą w wierzchołkach. */
const paintedMaterial = new MeshLambertMaterial({ vertexColors: true });

/** Numer wariantu jest ziarnem losowości. */
const fromCode = (create: (seed: number) => BufferGeometry): ModelSource => ({
  variants: VARIANTS,
  load: async (variant) => [{ geometry: create(variant), material: paintedMaterial }],
});

export const MODELS: Readonly<Record<ModelId, ModelSource>> = {
  tallGrass: fromCode(createTallGrass),
  bush: fromCode(createBush),
  deadTree: fromCode(createDeadTree),
  smallTree: fromCode(createSmallTree),
  largeTree: fromCode(createLargeTree),
};

const loaded = new Map<string, Promise<readonly ModelPart[]>>();

/** Każdy wariant powstaje raz. Ta sama obietnica za każdym razem, więc działa z `use()`. */
export function loadModel(id: ModelId, variant: number): Promise<readonly ModelPart[]> {
  const key = `${id}/${variant}`;
  let parts = loaded.get(key);
  if (!parts) {
    parts = MODELS[id].load(variant);
    loaded.set(key, parts);
  }
  return parts;
}
