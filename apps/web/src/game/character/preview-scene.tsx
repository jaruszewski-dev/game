'use client';

import { ModelInstances } from '../models/model-instances';
import type { GroundBounds, GroundPoint } from '../scene/grid';
import { SceneCanvas } from '../scene/scene-canvas';
import { terrainHeight } from '../scene/terrain';
import type { CharacterAnimation } from './animations';
import { type Appearance, GENDERS, HAIRSTYLES } from './appearance';
import { Character } from './character';

const BOUNDS: GroundBounds = { minX: -5, maxX: 5, minZ: -4, maxZ: 4 };
const SPACING = 1.1;

type PreviewSceneProps = {
  label: string;
  appearance: Appearance;
  animation: CharacterAnimation;
  facing: number;
};

/** Z przodu wybrana postać, za nią wszystkie fryzury w tym samym kolorze i drzewa dla skali. */
export default function PreviewScene({ label, appearance, animation, facing }: PreviewSceneProps) {
  const { hairColor } = appearance;
  const everyone = GENDERS.flatMap((gender) =>
    HAIRSTYLES[gender].map((hairstyle) => ({ gender, hairstyle, hairColor }) as Appearance),
  );
  const figure = (look: Appearance, { x, z }: GroundPoint) => (
    <group
      key={`${look.gender}/${look.hairstyle}/${z}`}
      position={[x, terrainHeight(x, z, BOUNDS), z]}
    >
      <Character appearance={look} animation={animation} facing={facing} />
    </group>
  );

  return (
    <SceneCanvas
      label={label}
      bounds={BOUNDS}
      target={{ x: -0.9, z: -0.4 }}
      view={{ distance: 6, polarAngle: 1.2, azimuth: 0 }}
    >
      <group key="selected">{figure(appearance, { x: 0, z: 2.2 })}</group>
      {everyone.map((look, i) => figure(look, { x: (i - 2.5) * SPACING, z: 0 }))}
      <ModelInstances id="largeTree" variant={0} placements={[{ x: 2.2, z: -1.6 }]} />
      <ModelInstances id="smallTree" variant={1} placements={[{ x: -2.4, z: -1.4 }]} />
    </SceneCanvas>
  );
}
