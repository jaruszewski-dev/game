import { OBSTACLES } from '@osada/game-data';
import type { BufferGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { MAX_GROUND_RELIEF } from '../scene/terrain';
import { loadModel, MODELS, type ModelId } from './models';

/** Na mapie stoi ok. 780 przeszkód, a każda rysuje się też do cienia. */
const MAX_TRIANGLES = 300;

const ids = Object.keys(MODELS) as ModelId[];
const cases = ids.flatMap((id) =>
  Array.from({ length: MODELS[id].variants }, (_, variant) => ({ id, variant })),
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

describe('modele przeszkód', () => {
  it('każda przeszkoda z game-data ma model', () => {
    expect(ids.sort()).toEqual(Object.keys(OBSTACLES).sort());
  });

  it.each(cases)('$id/$variant mieści się w kafelku przy każdym obrocie', async (model) => {
    const radii = (await verticesOf(model.id, model.variant)).map(({ x, z }) => Math.hypot(x, z));
    expect(Math.max(...radii)).toBeLessThanOrEqual(0.5);
  });

  it.each(cases)('$id/$variant zaczyna się w ziemi i wystaje ze śniegu', async (model) => {
    const heights = (await verticesOf(model.id, model.variant)).map(({ y }) => y);
    expect(Math.min(...heights)).toBeLessThanOrEqual(0);
    expect(Math.max(...heights)).toBeGreaterThan(MAX_GROUND_RELIEF + 0.3);
  });

  it.each(cases)('$id/$variant nadaje się do instancingu', async ({ id, variant }) => {
    const parts = await MODELS[id].load(variant);
    expect(parts).toHaveLength(1);
    for (const { geometry } of parts) {
      expect(geometry.getAttribute('position').count / 3).toBeLessThanOrEqual(MAX_TRIANGLES);
      for (const name of ['position', 'normal', 'color']) {
        expect(valuesOf(geometry, name).every(Number.isFinite)).toBe(true);
      }
    }
  });

  it('wszystkie modele z kodu mają wspólny materiał', async () => {
    const parts = await Promise.all(cases.map(({ id, variant }) => MODELS[id].load(variant)));
    expect(new Set(parts.flat().map(({ material }) => material)).size).toBe(1);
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
