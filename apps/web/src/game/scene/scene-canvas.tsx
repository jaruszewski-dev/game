import { Canvas } from '@react-three/fiber';
import type { ReactNode } from 'react';
import { NeutralToneMapping } from 'three';
import { useMediaQuery } from '../../hooks/use-media-query';
import { CameraControls } from './camera-controls';
import { type CameraView, cameraPosition } from './camera-limits';
import { type GameCamera, gameCameraLimits } from './game-camera';
import { GameCameraControls } from './game-camera-controls';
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
  view: CameraView;
  /** Kamera gry, bez obrotu. Bez niej kamerą podglądu można też obracać. */
  gameCamera?: GameCamera;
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
  gameCamera,
  groundHandlers,
  children,
}: SceneCanvasProps) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  const position = cameraPosition(target, view, gameCamera && gameCameraLimits(gameCamera));
  const [fogNear, fogFar] = gameCamera?.fog ?? [30, 200];
  const controls = { bounds, initialTarget: target, smooth: !reducedMotion };

  return (
    <Canvas
      role="img"
      aria-label={label}
      className="cursor-grab active:cursor-grabbing"
      gl={{ toneMapping: NeutralToneMapping }}
      shadows="percentage"
      dpr={[1, 2]}
      camera={{ fov: gameCamera?.fov ?? 50, near: 0.5, far: 400, position }}
    >
      <fog attach="fog" args={[PALETTE.skyHorizon, fogNear, fogFar]} />
      <Sky sunDirection={SUN_DIRECTION} />
      <Lights bounds={bounds} />
      <TerrainMesh bounds={bounds} groundHandlers={groundHandlers} />
      {children}
      {gameCamera ? (
        <GameCameraControls gameCamera={gameCamera} {...controls} />
      ) : (
        <CameraControls {...controls} />
      )}
    </Canvas>
  );
}
