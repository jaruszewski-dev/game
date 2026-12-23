import { Color, type MeshLambertMaterial, type SkinnedMesh, Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  CHARACTER_ANIMATIONS,
  type CharacterAnimation,
  characterClips,
  TOOL_OF,
  WALK_SPEED,
} from './animations';
import { type Appearance, GENDERS, HAIRSTYLES } from './appearance';
import { BODY_GROUPS } from './body';
import { type CharacterModel, createCharacter, facingTowards } from './character-model';

const MAX_TRIANGLES = 3200;
const FRAME = 1 / 60;

const looks = GENDERS.flatMap((gender) =>
  HAIRSTYLES[gender].map(
    (hairstyle) => ({ gender, hairstyle, hairColor: '#336699' }) as Appearance,
  ),
);
const look: Appearance = { gender: 'female', hairstyle: 'bob', hairColor: '#aa5500' };

const bodyOf = (model: CharacterModel) => model.root.getObjectByName('body') as SkinnedMesh;
const hairOf = (model: CharacterModel) =>
  (bodyOf(model).material as MeshLambertMaterial[])[BODY_GROUPS.hair] as MeshLambertMaterial;

/** Położenie punktu przypiętego do stawu, w układzie całego modelu. */
function pointOn(model: CharacterModel, joint: string, offset = new Vector3()): Vector3 {
  model.root.updateMatrixWorld(true);
  const bone = model.root.getObjectByName(joint);
  if (!bone) throw new Error(`Brak stawu ${joint}`);
  return model.root.worldToLocal(bone.localToWorld(offset.clone()));
}

function posed(animation: CharacterAnimation, seconds = 0): CharacterModel {
  const model = createCharacter(look);
  model.setAnimation(animation);
  model.update(0);
  if (seconds > 0) model.update(seconds);
  return model;
}

function vertices(model: CharacterModel): Vector3[] {
  model.root.updateMatrixWorld(true);
  const body = bodyOf(model);
  const { count } = body.geometry.getAttribute('position');
  return Array.from({ length: count }, (_, i) => body.getVertexPosition(i, new Vector3()));
}

describe('budowa postaci', () => {
  it.each(looks)('$gender/$hairstyle: buduje się w skali drzew', (appearance) => {
    const model = createCharacter(appearance);
    const { geometry } = bodyOf(model);
    for (const name of ['position', 'normal', 'color', 'skinIndex', 'skinWeight']) {
      expect(Array.from(geometry.getAttribute(name).array).every(Number.isFinite)).toBe(true);
    }
    expect(geometry.getAttribute('position').count / 3).toBeLessThanOrEqual(MAX_TRIANGLES);

    const points = vertices(model);
    const heights = points.map(({ y }) => y);
    expect(Math.min(...heights)).toBeGreaterThan(-0.03);
    expect(Math.max(...heights)).toBeGreaterThan(1.2);
    expect(Math.max(...heights)).toBeLessThan(1.45);
    // Stojąca postać nie wychodzi poza swój kafelek.
    expect(Math.max(...points.map(({ x, z }) => Math.hypot(x, z)))).toBeLessThanOrEqual(0.5);
  });

  it('każda fryzura ma inną bryłę', () => {
    const shapes = looks.map((appearance) => {
      const { geometry } = bodyOf(createCharacter(appearance));
      const { start = 0, count = 0 } = geometry.groups[BODY_GROUPS.hair] ?? {};
      return Array.from(geometry.getAttribute('position').array)
        .slice(start * 3, (start + count) * 3)
        .join();
    });
    expect(new Set(shapes).size).toBe(looks.length);
  });

  it.each(looks)('$gender/$hairstyle: jeden kolor dla włosów i brwi', (appearance) => {
    const model = createCharacter(appearance);
    expect(hairOf(model).color).toEqual(new Color('#336699'));

    const { geometry } = bodyOf(model);
    const { start = 0, count = 0 } = geometry.groups[BODY_GROUPS.hair] ?? {};
    const [position, color] = [geometry.getAttribute('position'), geometry.getAttribute('color')];
    let brows = 0;
    let topOfHead = 0;
    for (let i = start; i < start + count; i++) {
      // Wierzchołki niosą tylko jasność pasm, więc odcień pochodzi wyłącznie z materiału.
      expect(color.getX(i)).toBe(color.getY(i));
      expect(color.getX(i)).toBe(color.getZ(i));
      const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)];
      if (z > 0.13 && Math.abs(x) < 0.11 && y > 1.07 && y < 1.12) brows++;
      if (y > 1.2) topOfHead++;
    }
    expect(brows).toBeGreaterThan(0);
    expect(topOfHead).toBeGreaterThan(0);
  });
});

describe('zmiana wyglądu na żywo', () => {
  it('kolor zmienia się bez przebudowy bryły', () => {
    const model = createCharacter(look);
    const { geometry } = bodyOf(model);
    model.setAppearance({ ...look, hairColor: '#00ff88' });
    expect(hairOf(model).color).toEqual(new Color('#00ff88'));
    expect(bodyOf(model).geometry).toBe(geometry);
  });

  it('nowa fryzura zwalnia starą bryłę i nie rusza szkieletu', () => {
    const model = posed('walk', 0.2);
    const { geometry, skeleton } = bodyOf(model);
    const disposed = vi.fn();
    geometry.addEventListener('dispose', disposed);
    const foot = pointOn(model, 'shinLeft');
    model.setAppearance({ gender: 'male', hairstyle: 'curly', hairColor: look.hairColor });
    expect(disposed).toHaveBeenCalledOnce();
    expect(bodyOf(model).geometry).not.toBe(geometry);
    expect(bodyOf(model).skeleton).toBe(skeleton);
    expect(pointOn(model, 'shinLeft')).toEqual(foot);
  });

  it('dispose zwalnia bryłę i materiały', () => {
    const model = createCharacter(look);
    const disposed = vi.fn();
    bodyOf(model).geometry.addEventListener('dispose', disposed);
    for (const material of bodyOf(model).material as MeshLambertMaterial[]) {
      material.addEventListener('dispose', disposed);
    }
    model.dispose();
    expect(disposed).toHaveBeenCalledTimes(3);
  });
});

describe('animacje', () => {
  it.each(CHARACTER_ANIMATIONS)('%s: rusza się i zapętla bez przeskoku', (animation) => {
    const { tracks, duration } = characterClips()[animation];
    expect(duration).toBeGreaterThan(0);
    let moving = false;
    for (const track of tracks) {
      const size = track.getValueSize();
      const values = Array.from(track.values);
      expect(values.every(Number.isFinite)).toBe(true);
      const first = values.slice(0, size);
      values.slice(-size).forEach((value, i) => {
        expect(value).toBeCloseTo(first[i] ?? Number.NaN, 5);
      });
      moving ||= values.some((value, i) => Math.abs(value - (first[i % size] ?? 0)) > 0.02);
    }
    expect(moving).toBe(true);
  });

  it.each(CHARACTER_ANIMATIONS)('%s: stopy nie wchodzą głęboko w ziemię', (animation) => {
    const { duration } = characterClips()[animation];
    for (let i = 0; i < 12; i++) {
      const lowest = Math.min(...vertices(posed(animation, (duration * i) / 12)).map(({ y }) => y));
      expect(lowest).toBeGreaterThan(-0.08);
      expect(lowest).toBeLessThan(0.03);
    }
  });

  it('stopa na ziemi cofa się z prędkością chodu', () => {
    const sole = new Vector3(0, -0.24, 0);
    const before = pointOn(posed('walk', 0.05), 'shinLeft', sole);
    const after = pointOn(posed('walk', 0.15), 'shinLeft', sole);
    expect(before.y).toBeCloseTo(0, 1);
    expect((before.z - after.z) / 0.1).toBeCloseTo(WALK_SPEED, 1);
  });

  it.each(['chop', 'mow', 'till'] as const)('%s: obie dłonie trzymają trzonek', (animation) => {
    const { duration } = characterClips()[animation];
    for (let i = 0; i < 16; i++) {
      const model = posed(animation, (duration * i) / 16);
      for (const side of ['Left', 'Right']) {
        const hand = pointOn(model, `forearm${side}`, new Vector3(0, -0.19, 0));
        const tool = model.root.getObjectByName('tool');
        const inTool = tool?.worldToLocal(model.root.localToWorld(hand));
        expect(Math.hypot(inTool?.x ?? 1, inTool?.z ?? 1)).toBeLessThan(0.04);
      }
    }
  });

  it('widać tylko narzędzie bieżącej pracy', () => {
    for (const animation of CHARACTER_ANIMATIONS) {
      const visible = posed(animation)
        .root.getObjectByName('tool')
        ?.children.filter((tool) => tool.visible);
      expect(visible?.map(({ name }) => name)).toEqual(
        TOOL_OF[animation] ? [TOOL_OF[animation]] : [],
      );
    }
  });

  it('przejście jest płynne, także przerwane w połowie', () => {
    const model = posed('idle');
    const hand = () => pointOn(model, 'forearmRight', new Vector3(0, -0.19, 0));
    let previous = hand();
    let largest = 0;
    const run = (animation: CharacterAnimation, frames: number) => {
      model.setAnimation(animation);
      for (let i = 0; i < frames; i++) {
        model.update(FRAME);
        const next = hand();
        largest = Math.max(largest, next.distanceTo(previous));
        previous = next;
      }
    };
    run('chop', 8);
    run('walk', 5);
    run('mow', 6);
    run('idle', 90);
    // Cała droga dłoni to ok. 0,5; bez przejść pokonałaby ją w jednej klatce.
    expect(largest).toBeLessThan(0.12);
    expect(
      previous.distanceTo(pointOn(posed('idle'), 'forearmRight', new Vector3(0, -0.19, 0))),
    ).toBeLessThan(0.05);
  });

  it('przy ograniczonych animacjach pokazuje nieruchomą pozę od razu', () => {
    const model = posed('idle');
    model.setStill(true);
    model.setAnimation('chop');
    model.setFacing(2);
    model.update(FRAME);
    const hand = pointOn(model, 'forearmRight');
    expect(model.root.rotation.y).toBeCloseTo(2);
    expect(hand.y).toBeGreaterThan(0.6);
    model.update(0.4);
    expect(pointOn(model, 'forearmRight').distanceTo(hand)).toBeLessThan(1e-6);
  });
});

describe('kierunek', () => {
  it.each([
    ['południe', { x: 0, z: 1 }, 0],
    ['wschód', { x: 1, z: 0 }, Math.PI / 2],
    ['zachód', { x: -1, z: 0 }, -Math.PI / 2],
  ])('patrzy na %s', (_, to, expected) => {
    expect(facingTowards({ x: 0, z: 0 }, to)).toBeCloseTo(expected);
  });

  it('obraca się płynnie i krótszą drogą', () => {
    const model = posed('idle');
    model.setFacing(3);
    for (let i = 0; i < 120; i++) model.update(FRAME);
    expect(model.root.rotation.y).toBeCloseTo(3, 2);
    model.setFacing(-3);
    model.update(FRAME);
    expect(model.root.rotation.y).toBeGreaterThan(3);
    expect(model.root.rotation.y).toBeLessThan(3.2);
    for (let i = 0; i < 120; i++) model.update(FRAME);
    expect(Math.cos(model.root.rotation.y)).toBeCloseTo(Math.cos(3), 2);
    expect(Math.sin(model.root.rotation.y)).toBeCloseTo(Math.sin(-3), 2);
  });
});
