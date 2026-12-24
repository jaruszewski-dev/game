'use client';

import { useMediaQuery } from '../../hooks/use-media-query';
import { ModelInstances, type Placement } from '../models/model-instances';
import type { GroundBounds } from '../scene/grid';
import { PALETTE } from '../scene/palette';
import { SceneCanvas } from '../scene/scene-canvas';
import { Snowfall } from '../scene/snowfall';
import { terrainHeight } from '../scene/terrain';
import type { Appearance } from './appearance';
import { Character } from './character';

const BOUNDS: GroundBounds = { minX: -6, maxX: 6, minZ: -6, maxZ: 4 };
/** Na lewo od środka, bo po prawej stoi okno kreatora, i bliżej kamery niż jej cel. */
const SPOT = { x: -0.72, z: 3 };

const LARGE_TREES: Placement[] = [
  { x: -4.6, z: -3.4 },
  { x: 2.6, z: -4.6, rotation: 2 },
];
const SMALL_TREES: Placement[] = [
  { x: -3, z: -1.6 },
  { x: 0.9, z: -2.6, rotation: 1 },
];
const BUSHES: Placement[] = [{ x: 0.5, z: -0.4 }];

type CreatorSceneProps = { label: string; appearance: Appearance; facing: number };

export default function CreatorScene({ label, appearance, facing }: CreatorSceneProps) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  return (
    <SceneCanvas
      label={label}
      bounds={BOUNDS}
      target={{ x: 0, z: -0.4 }}
      view={{ distance: 6, polarAngle: 1.25, azimuth: 0 }}
    >
      {/* Słońce świeci zza postaci, więc twarz i włosy doświetla światło od kamery, białe, żeby
          nie zmieniało wybranego koloru. */}
      <directionalLight color={PALETTE.snow} intensity={1.6} position={[1.5, 2.5, 6]} />
      <group position={[SPOT.x, terrainHeight(SPOT.x, SPOT.z, BOUNDS), SPOT.z]}>
        <Character appearance={appearance} facing={facing} />
      </group>
      <ModelInstances id="largeTree" variant={0} placements={LARGE_TREES} />
      <ModelInstances id="smallTree" variant={1} placements={SMALL_TREES} />
      <ModelInstances id="bush" variant={0} placements={BUSHES} />
      <Snowfall animated={!reducedMotion} />
    </SceneCanvas>
  );
}
