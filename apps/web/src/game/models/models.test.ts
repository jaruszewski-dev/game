import { CROPS, type CropId, OBSTACLES, type ObstacleId } from '@osada/game-data';
import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { MAX_GROUND_RELIEF } from '../scene/terrain';
import { BED_SOIL_HEIGHT } from './bed';
import { CABIN_CHIMNEY } from './buildings';
import { CROP_STAGES } from './crops';
import {
  cropModelId,
  loadModel,
  MODELS,
  type ModelId,
  SETTLEMENT_MODEL_IDS,
  type SettlementModelId,
} from './models';

/** Na mapie stoi ok. 780 przeszkód albo setki grządek z uprawami, a wszystko rysuje się też do cienia. */
const MAX_TRIANGLES = 300;
/** Budynków jest w kadrze kilka, więc mogą mieć więcej szczegółów. */
const MAX_BUILDING_TRIANGLES = 1700;
const isSettlement = (id: ModelId) => SETTLEMENT_MODEL_IDS.includes(id as SettlementModelId);

const ids = Object.keys(MODELS) as ModelId[];
const withVariants = <Id extends ModelId>(models: readonly Id[]) =>
  models.flatMap((id) =>
    Array.from({ length: MODELS[id].variants }, (_, variant) => ({ id, variant })),
  );
const cases = withVariants(ids);

const obstacleCases = withVariants(Object.keys(OBSTACLES) as ObstacleId[]);
const cropIds = Object.keys(CROPS) as CropId[];
const cropModelIds = cropIds.flatMap((cropId) =>
  CROP_STAGES.map((stage) => cropModelId(cropId, stage)),
);

const geometriesOf = async (id: ModelId, variant: number): Promise<BufferGeometry[]> =>
  (await MODELS[id].load(variant)).map(({ geometry }) => geometry);

const valuesOf = (geometry: BufferGeometry, name: string) =>
  Array.from(geometry.getAttribute(name).array);

async function verticesOf(id: ModelId, variant: number) {
  const vertices: { x: number; y: number; z: number }[] = [];
  for (const geometry of await geometriesOf(id, variant)) {
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      vertices.push({ x: position.getX(i), y: position.getY(i), z: position.getZ(i) });
    }
  }
  return vertices;
}

const heightOf = async (id: ModelId, variant: number) =>
  Math.max(...(await verticesOf(id, variant)).map(({ y }) => y));

describe('modele przeszkód', () => {
  it.each(obstacleCases)('$id/$variant mieści się w kafelku przy każdym obrocie', async (model) => {
    const radii = (await verticesOf(model.id, model.variant)).map(({ x, z }) => Math.hypot(x, z));
    expect(Math.max(...radii)).toBeLessThanOrEqual(0.5);
  });

  it.each(obstacleCases)('$id/$variant zaczyna się w ziemi i wystaje ze śniegu', async (model) => {
    const heights = (await verticesOf(model.id, model.variant)).map(({ y }) => y);
    expect(Math.min(...heights)).toBeLessThanOrEqual(0);
    expect(Math.max(...heights)).toBeGreaterThan(MAX_GROUND_RELIEF + 0.3);
  });
});

describe('grządka', () => {
  it.each(withVariants(['bed']))(
    '$id/$variant wypełnia kafelek i z niego nie wychodzi',
    async ({ id, variant }) => {
      const reach = (await verticesOf(id, variant)).flatMap(({ x, z }) => [
        Math.abs(x),
        Math.abs(z),
      ]);
      expect(Math.max(...reach)).toBeLessThan(0.5);
      expect(Math.max(...reach)).toBeGreaterThan(0.45);
    },
  );

  it.each(withVariants(['bed']))(
    '$id/$variant chowa nierówności śniegu',
    async ({ id, variant }) => {
      const heights = (await verticesOf(id, variant)).map(({ y }) => y);
      expect(Math.min(...heights)).toBeLessThan(0);
      // Tylko dół skrzyni jest pod śniegiem; ziemia i deski leżą nad najwyższą zaspą.
      expect(Math.min(...heights.filter((y) => y > 0))).toBeGreaterThan(MAX_GROUND_RELIEF);
    },
  );
});

describe('uprawy', () => {
  it.each(cropIds)('%s ma wszystkie etapy', (cropId) => {
    for (const stage of CROP_STAGES) {
      expect(MODELS[cropModelId(cropId, stage)].variants).toBeGreaterThan(0);
    }
  });

  it.each(withVariants(cropModelIds))(
    '$id/$variant rośnie z ziemi w swoim kafelku',
    async ({ id, variant }) => {
      const vertices = await verticesOf(id, variant);
      const reach = vertices.flatMap(({ x, z }) => [Math.abs(x), Math.abs(z)]);
      expect(Math.max(...reach)).toBeLessThan(0.5);
      const heights = vertices.map(({ y }) => y);
      expect(Math.min(...heights)).toBeGreaterThan(0);
      expect(Math.min(...heights)).toBeLessThan(BED_SOIL_HEIGHT);
      expect(Math.max(...heights)).toBeGreaterThan(BED_SOIL_HEIGHT);
    },
  );

  it.each(cropIds)('%s: gotowy plon jest wyższy niż rosnący', async (cropId) => {
    const [growing, ready] = await Promise.all([
      heightOf(cropModelId(cropId, 'growing'), 0),
      heightOf(cropModelId(cropId, 'ready'), 0),
    ]);
    expect(ready).toBeGreaterThan(growing);
  });

  it('gotowe plony różnią się wysokością, nie tylko kolorem', async () => {
    const heights = await Promise.all(cropIds.map((id) => heightOf(cropModelId(id, 'ready'), 0)));
    heights.sort((a, b) => a - b);
    for (const [i, height] of heights.slice(1).entries()) {
      expect(height - (heights[i] ?? 0)).toBeGreaterThan(0.1);
    }
  });
});

describe('zabudowa', () => {
  it.each(withVariants(SETTLEMENT_MODEL_IDS))(
    '$id/$variant zaczyna się w ziemi i wystaje ze śniegu',
    async ({ id, variant }) => {
      const heights = (await verticesOf(id, variant)).map(({ y }) => y);
      expect(Math.min(...heights)).toBeLessThanOrEqual(0);
      expect(Math.max(...heights)).toBeGreaterThan(MAX_GROUND_RELIEF + 0.3);
    },
  );

  it('wylot komina jest nad dachem w miejscu, z którego leci dym', async () => {
    const near = (await verticesOf('cabin', 0)).filter(
      ({ x, z }) => Math.hypot(x - CABIN_CHIMNEY.x, z - CABIN_CHIMNEY.z) < 0.3,
    );
    expect(Math.max(...near.map(({ y }) => y))).toBeCloseTo(CABIN_CHIMNEY.y, 1);
  });
});

describe('wszystkie modele', () => {
  it('każda przeszkoda i uprawa z game-data ma model', () => {
    expect([...ids].sort()).toEqual(
      [...Object.keys(OBSTACLES), 'bed', ...cropModelIds, ...SETTLEMENT_MODEL_IDS].sort(),
    );
  });

  it.each(cases)('$id/$variant nadaje się do instancingu', async ({ id, variant }) => {
    const parts = await MODELS[id].load(variant);
    // Chata ma osobno świecące szyby.
    expect(parts).toHaveLength(id === 'cabin' ? 2 : 1);
    const limit = isSettlement(id) ? MAX_BUILDING_TRIANGLES : MAX_TRIANGLES;
    for (const { geometry } of parts) {
      expect(geometry.getAttribute('position').count / 3).toBeLessThanOrEqual(limit);
      for (const name of ['position', 'normal', 'color']) {
        expect(valuesOf(geometry, name).every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('wszystkie modele z kodu mają wspólny materiał, a szyby drugi', async () => {
    const parts = await Promise.all(cases.map(({ id, variant }) => MODELS[id].load(variant)));
    expect(new Set(parts.flat().map(({ material }) => material)).size).toBe(2);
  });

  it.each(cases)('$id/$variant: to samo ziarno daje ten sam model', async ({ id, variant }) => {
    const [first, second] = await Promise.all([
      geometriesOf(id, variant),
      geometriesOf(id, variant),
    ]);
    for (const name of ['position', 'normal', 'color']) {
      expect(first.map((geometry) => valuesOf(geometry, name))).toEqual(
        second.map((geometry) => valuesOf(geometry, name)),
      );
    }
  });

  it.each(ids)('%s: warianty różnią się od siebie', async (id) => {
    const shapes = await Promise.all(
      Array.from({ length: MODELS[id].variants }, async (_, variant) =>
        JSON.stringify(await verticesOf(id, variant)),
      ),
    );
    expect(new Set(shapes).size).toBe(MODELS[id].variants);
  });

  it('wczytany model jest współdzielony', () => {
    expect(loadModel('bush', 1)).toBe(loadModel('bush', 1));
    expect(loadModel('bush', 1)).not.toBe(loadModel('bush', 2));
  });
});
