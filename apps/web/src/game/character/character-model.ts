import {
  type AnimationAction,
  AnimationMixer,
  Group,
  Mesh,
  MeshLambertMaterial,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Vector3,
} from 'three';
import {
  CHARACTER_ANIMATIONS,
  type CharacterAnimation,
  characterClips,
  stillTime,
  TOOL_OF,
} from './animations';
import type { Appearance } from './appearance';
import { BODY_GROUPS, createBodyGeometry } from './body';
import { createBones, JOINT_IDS } from './skeleton';
import { createToolGeometry } from './tools';

/**
 * Wspólny interfejs postaci. Stoi na (0, 0, 0), Y w górę, przy obrocie 0 patrzy na +Z (południe).
 *
 * Podmiana na `.glb`: funkcja przyjmująca wczytany plik zwraca ten sam typ. Szkielet z nazwami
 * z `skeleton.ts` może użyć tutejszych klipów, inny przynosi własne. Reszta gry się nie zmienia.
 */
export type CharacterModel = {
  readonly root: Group;
  /** Zmienia wygląd w miejscu, bez przerywania animacji. */
  setAppearance(appearance: Appearance): void;
  setAnimation(animation: CharacterAnimation): void;
  /** Kierunek w radianach, patrz `facingTowards`. */
  setFacing(facing: number): void;
  /** Nieruchome pozy i natychmiastowe przejścia zamiast animacji. */
  setStill(still: boolean): void;
  /** Wywoływane w każdej klatce; nie tworzy obiektów. */
  update(deltaSeconds: number): void;
  /** Zwalnia pamięć karty graficznej. Ponowne narysowanie modelu wczyta ją od nowa. */
  dispose(): void;
};

/** Szybkość wygaszania różnicy: po ok. 0,3 s zostaje 5%. */
const BLEND_RATE = 10;
const TURN_RATE = 12;
const FULL_TURN = Math.PI * 2;

/** Obrót, przy którym postać idąca z `from` do `to` patrzy przed siebie. */
export function facingTowards(
  from: { x: number; z: number },
  to: { x: number; z: number },
): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

/** Najkrótszy obrót z `from` do `to`, od -π do π. */
const shortestTurn = (from: number, to: number) => {
  const difference = (to - from) % FULL_TURN;
  if (difference > Math.PI) return difference - FULL_TURN;
  return difference < -Math.PI ? difference + FULL_TURN : difference;
};

type Layer = {
  id: CharacterAnimation;
  action: AnimationAction;
  weight: number;
  stillTime: number;
  tool: Mesh | null;
};

export function createCharacter(initial: Appearance): CharacterModel {
  const root = new Group();
  const bones = createBones();
  root.add(bones.hips);
  root.updateMatrixWorld(true);

  const painted = new MeshLambertMaterial({ vertexColors: true });
  const hair = new MeshLambertMaterial({ vertexColors: true });
  const materials = [];
  materials[BODY_GROUPS.painted] = painted;
  materials[BODY_GROUPS.hair] = hair;

  let shape = `${initial.gender}/${initial.hairstyle}`;
  hair.color.set(initial.hairColor);
  const body = new SkinnedMesh(createBodyGeometry(initial), materials);
  body.name = 'body';
  body.castShadow = true;
  body.receiveShadow = true;
  // Stała kula obejmująca każdą pozę; inaczej three liczyłby ją z pierwszej klatki.
  body.boundingSphere = new Sphere(new Vector3(0, 0.7, 0), 1.1);
  root.add(body);
  body.bind(new Skeleton(JOINT_IDS.map((id) => bones[id])));

  const mixer = new AnimationMixer(root);
  const clips = characterClips();
  const tools: Mesh[] = [];
  const layers: Layer[] = CHARACTER_ANIMATIONS.map((id) => {
    const action = mixer.clipAction(clips[id]);
    const toolId = TOOL_OF[id];
    let tool: Mesh | null = null;
    if (toolId) {
      tool = new Mesh(createToolGeometry(toolId), painted);
      tool.name = toolId;
      tool.visible = false;
      tool.castShadow = true;
      tool.receiveShadow = true;
      bones.tool.add(tool);
      tools.push(tool);
    }
    action.play();
    return { id, action, weight: 0, stillTime: stillTime(id), tool };
  });

  let current: CharacterAnimation = 'idle';
  let targetFacing = 0;
  let still = false;
  let started = false;

  const update = (delta: number) => {
    // Pierwsza klatka od razu pokazuje zadaną pozę, bez przejścia od postoju.
    const instant = still || !started;
    started = true;
    const blend = instant ? 1 : 1 - Math.exp(-delta * BLEND_RATE);
    for (const layer of layers) {
      const target = layer.id === current ? 1 : 0;
      // Wspólny współczynnik zachowuje sumę wag równą 1, także po przerwaniu przejścia.
      layer.weight += (target - layer.weight) * blend;
      if (Math.abs(target - layer.weight) < 0.001) layer.weight = target;
      layer.action.setEffectiveWeight(layer.weight);
      if (still) layer.action.time = layer.stillTime;
      if (layer.tool) {
        // Narzędzie wyrasta w dłoniach w drugiej połowie przejścia, a znika na początku następnego.
        const size = layer.weight * 2 - 1;
        layer.tool.visible = size > 0.02;
        layer.tool.scale.setScalar(Math.max(size, 0.02));
      }
    }
    mixer.update(still ? 0 : delta);

    const turn = shortestTurn(root.rotation.y, targetFacing);
    root.rotation.y += instant ? turn : turn * (1 - Math.exp(-delta * TURN_RATE));
  };
  update(0);
  started = false;

  return {
    root,
    setAppearance(next) {
      hair.color.set(next.hairColor);
      const nextShape = `${next.gender}/${next.hairstyle}`;
      if (nextShape === shape) return;
      shape = nextShape;
      body.geometry.dispose();
      body.geometry = createBodyGeometry(next);
    },
    setAnimation(next) {
      if (next === current) return;
      current = next;
      const layer = layers.find(({ id }) => id === next);
      // Od początku, chyba że poprzednią odsłonę jeszcze widać. Próg jest niski, bo dźwięk pracy
      // zawsze liczy rytm od początku (`work-beat.ts`).
      if (layer && layer.weight < 0.05) layer.action.time = 0;
    },
    setFacing(facing) {
      targetFacing = facing;
    },
    setStill(next) {
      still = next;
    },
    update,
    dispose() {
      body.geometry.dispose();
      body.skeleton.dispose();
      for (const tool of tools) tool.geometry.dispose();
      painted.dispose();
      hair.dispose();
    },
  };
}
