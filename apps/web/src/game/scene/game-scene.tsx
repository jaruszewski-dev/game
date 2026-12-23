'use client';

import { START_MAP, START_MAP_SIZE } from '@osada/game-data';
import { Canvas } from '@react-three/fiber';
import { NeutralToneMapping, Vector3 } from 'three';
import { useMediaQuery } from '../../hooks/use-media-query';
import { CameraControls } from './camera-controls';
import { cameraPosition } from './camera-limits';
import { mapBounds, tileToWorld } from './grid';
import { PALETTE } from './palette';
import { Sky } from './sky';
import { Snowfall } from './snowfall';
import { TerrainMesh } from './terrain-mesh';

const BOUNDS = mapBounds(START_MAP_SIZE);
const START = tileToWorld(START_MAP.start);
const CENTER = (START_MAP_SIZE - 1) / 2;
/** Niskie słońce na zachodzie: długie cienie i wyraźne ścianki śniegu. */
const SUN_DIRECTION = new Vector3(-0.76, 0.37, -0.5).normalize();
const SUN_DISTANCE = 50;
/** Połowa przekątnej mapy z zapasem na zaspy. */
const SHADOW_RANGE = START_MAP_SIZE * 0.75;

function Lights() {
  return (
    <>
      <hemisphereLight args={[PALETTE.skyLight, PALETTE.bounceLight, 2.35]} />
      <directionalLight
        color={PALETTE.sunLight}
        intensity={3.7}
        position={[
          CENTER + SUN_DIRECTION.x * SUN_DISTANCE,
          SUN_DIRECTION.y * SUN_DISTANCE,
          CENTER + SUN_DIRECTION.z * SUN_DISTANCE,
        ]}
        target-position={[CENTER, 0, CENTER]}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-normalBias={0.05}
      >
        <orthographicCamera
          attach="shadow-camera"
          args={[-SHADOW_RANGE, SHADOW_RANGE, SHADOW_RANGE, -SHADOW_RANGE, 1, 100]}
        />
      </directionalLight>
    </>
  );
}

export default function GameScene({ label }: { label: string }) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  return (
    <Canvas
      role="img"
      aria-label={label}
      className="cursor-grab active:cursor-grabbing"
      gl={{ toneMapping: NeutralToneMapping }}
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ fov: 50, near: 0.5, far: 400, position: cameraPosition(START) }}
    >
      <fog attach="fog" args={[PALETTE.skyHorizon, 30, 200]} />
      <Sky sunDirection={SUN_DIRECTION} />
      <Lights />
      <TerrainMesh bounds={BOUNDS} />
      <Snowfall animated={!reducedMotion} />
      <CameraControls bounds={BOUNDS} initialTarget={START} smooth={!reducedMotion} />
    </Canvas>
  );
}
