import type { CropId, ObstacleId } from '@osada/game-data';
import { type BufferGeometry, type Material, MeshBasicMaterial, MeshLambertMaterial } from 'three';
import { createBed } from './bed';
import {
  createCabin,
  createFence,
  createPlayerCabin,
  createWell,
  createWoodpile,
} from './buildings';
import { CROP_SHAPES, type CropStage } from './crops';
import { createPickup } from './pickup';
import {
  createBush,
  createDeadTree,
  createLargeTree,
  createSmallTree,
  createTallGrass,
} from './vegetation';

export type CropModelId = `${CropId}-${CropStage}`;
/** Zabudowa osady: na razie tylko dekoracja, bez miejsca w regułach gry. */
export const SETTLEMENT_MODEL_IDS = ['fence', 'woodpile', 'well', 'cabin'] as const;
export type SettlementModelId = (typeof SETTLEMENT_MODEL_IDS)[number];
/** Dobytek gracza na mapie startowej: domek zajmuje 3 x 3 kafelki, pickup 2 x 3 (wzdłuż osi Z). */
export const HOMESTEAD_MODEL_IDS = ['pickup', 'playerCabin'] as const;
export type HomesteadModelId = (typeof HOMESTEAD_MODEL_IDS)[number];
export type ModelId = ObstacleId | 'bed' | CropModelId | SettlementModelId | HomesteadModelId;

/** Model rośliny na danym etapie. Stawiamy go w tym samym punkcie co grządkę pod nim. */
export const cropModelId = (cropId: CropId, stage: CropStage): CropModelId => `${cropId}-${stage}`;

/** Jedna część to jedno wywołanie rysowania na wariant, niezależnie od liczby egzemplarzy. */
export type ModelPart = { geometry: BufferGeometry; material: Material };

/**
 * Wspólny interfejs modeli. Model stoi na środku kafelka: punkt (0, 0, 0) to ziemia, Y w górę,
 * jednostka to bok kafelka. Przeszkoda mieści się w kole o średnicy 1, więc można ją dowolnie
 * obracać. Grządka i uprawy wypełniają kwadrat, a zagony biegną wzdłuż osi X: obracamy je razem
 * i tylko o 0 albo 180 stopni. Zabudowa bywa większa niż kafelek; przód ma od strony +Z.
 *
 * Podmiana na `.glb`: `load` wczytuje plik i zwraca części z jego siatek
 * (geometrie z zastosowaną macierzą siatki). Reszta gry się nie zmienia.
 */
export type ModelSource = {
  /** Warianty mają numery od 0 do `variants - 1`. */
  variants: number;
  load(variant: number): Promise<readonly ModelPart[]>;
};

const OBSTACLE_VARIANTS = 4;
const BED_VARIANTS = 3;
/** Mało, bo każdy etap każdej uprawy to osobne wywołania rysowania. */
const CROP_VARIANTS = 2;
const CABIN_VARIANTS = 3;

/** Wspólny dla wszystkich modeli z kodu: kolory siedzą w wierzchołkach. */
const paintedMaterial = new MeshLambertMaterial({ vertexColors: true });
/** Szyby i reflektory: nie zależą od słońca ani cienia. */
const glowingMaterial = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });

/** Numer wariantu jest ziarnem losowości. */
const fromCode = (
  create: (seed: number) => BufferGeometry,
  variants = OBSTACLE_VARIANTS,
): ModelSource => ({
  variants,
  load: async (variant) => [{ geometry: create(variant), material: paintedMaterial }],
});

/** Model z osobną częścią na szyby i światła. */
const withGlass = (
  create: (seed: number) => { body: BufferGeometry; glass: BufferGeometry },
  variants: number,
): ModelSource => ({
  variants,
  load: async (variant) => {
    const { body, glass } = create(variant);
    return [
      { geometry: body, material: paintedMaterial },
      { geometry: glass, material: glowingMaterial },
    ];
  },
});

export const MODELS: Readonly<Record<ModelId, ModelSource>> = {
  tallGrass: fromCode(createTallGrass),
  bush: fromCode(createBush),
  deadTree: fromCode(createDeadTree),
  smallTree: fromCode(createSmallTree),
  largeTree: fromCode(createLargeTree),
  bed: fromCode(createBed, BED_VARIANTS),
  'grain-sown': fromCode(CROP_SHAPES.grain.sown, CROP_VARIANTS),
  'grain-growing': fromCode(CROP_SHAPES.grain.growing, CROP_VARIANTS),
  'grain-ready': fromCode(CROP_SHAPES.grain.ready, CROP_VARIANTS),
  'potato-sown': fromCode(CROP_SHAPES.potato.sown, CROP_VARIANTS),
  'potato-growing': fromCode(CROP_SHAPES.potato.growing, CROP_VARIANTS),
  'potato-ready': fromCode(CROP_SHAPES.potato.ready, CROP_VARIANTS),
  'carrot-sown': fromCode(CROP_SHAPES.carrot.sown, CROP_VARIANTS),
  'carrot-growing': fromCode(CROP_SHAPES.carrot.growing, CROP_VARIANTS),
  'carrot-ready': fromCode(CROP_SHAPES.carrot.ready, CROP_VARIANTS),
  'tomato-sown': fromCode(CROP_SHAPES.tomato.sown, CROP_VARIANTS),
  'tomato-growing': fromCode(CROP_SHAPES.tomato.growing, CROP_VARIANTS),
  'tomato-ready': fromCode(CROP_SHAPES.tomato.ready, CROP_VARIANTS),
  cabin: withGlass(createCabin, CABIN_VARIANTS),
  fence: fromCode(createFence, 2),
  woodpile: fromCode(createWoodpile, 2),
  well: fromCode(createWell, 1),
  playerCabin: withGlass(createPlayerCabin, 1),
  pickup: withGlass(createPickup, 1),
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
