import { Canvas } from '@react-three/fiber';
import type { ReactNode } from 'react';
import { NeutralToneMapping } from 'three';
import { useMediaQuery } from '../../hooks/use-media-query';
import { CameraControls } from './camera-controls';
import { type CameraView, cameraPosition } from './camera-limits';
import type { GroundBounds, GroundPoint } from './grid';
import { Lights, SUN_DIRECTION } from './lights';
import { PALETTE } from './palette';
import { Sky } from './sky';
import { TerrainMesh } from './terrain-mesh';
import type { GroundHandlers } from './tile-pointer';

type SceneCanvasProps = {
  label: string;
  bounds: GroundBounds;
  /** Punkt, na który kamera patrzy na początku. */
  target: GroundPoint;
  view?: CameraView;
  /** Obsługa myszy na terenie; bez niej nic nie śledzi kursora. */
  groundHandlers?: GroundHandlers;
  children?: ReactNode;
};

/** Zimowe otoczenie wspólne dla gry i podglądu modeli: niebo, światło, śnieg na ziemi i kamera. */
export function SceneCanvas({
  label,
  bounds,
  target,
  view,
  groundHandlers,
  children,
}: SceneCanvasProps) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  return (
    <Canvas
      role="img"
      aria-label={label}
      className="cursor-grab active:cursor-grabbing"
      gl={{ toneMapping: NeutralToneMapping }}
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ fov: 50, near: 0.5, far: 400, position: cameraPosition(target, view) }}
    >
      <fog attach="fog" args={[PALETTE.skyHorizon, 30, 200]} />
      <Sky sunDirection={SUN_DIRECTION} />
      <Lights bounds={bounds} />
      <TerrainMesh bounds={bounds} groundHandlers={groundHandlers} />
      {children}
      <CameraControls bounds={bounds} initialTarget={target} smooth={!reducedMotion} />
    </Canvas>
  );
}
