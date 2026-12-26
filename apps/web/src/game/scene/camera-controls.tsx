import { MapControls } from '@react-three/drei';
import { type ComponentRef, useCallback, useRef } from 'react';
import { CAMERA_LIMITS, clampTarget } from './camera-limits';
import type { GroundBounds, GroundPoint } from './grid';

type CameraControlsProps = {
  bounds: GroundBounds;
  initialTarget: GroundPoint;
  smooth: boolean;
};

/** Podglądy: lewy przycisk przesuwa, prawy obraca, kółko przybliża. */
export function CameraControls({ bounds, initialTarget, smooth }: CameraControlsProps) {
  const controls = useRef<ComponentRef<typeof MapControls>>(null);

  // Kamera przesuwa się razem z celem, więc na krawędzi mapy nie zmienia kąta ani zoomu.
  const keepTargetOnMap = useCallback(() => {
    if (!controls.current) return;
    const { target, object: camera } = controls.current;
    const { x, z } = clampTarget(target, bounds);
    camera.position.x += x - target.x;
    camera.position.z += z - target.z;
    target.x = x;
    target.z = z;
  }, [bounds]);

  return (
    <MapControls
      ref={controls}
      makeDefault
      target={[initialTarget.x, 0, initialTarget.z]}
      onChange={keepTargetOnMap}
      enableDamping={smooth}
      dampingFactor={0.12}
      zoomSpeed={0.8}
      {...CAMERA_LIMITS}
    />
  );
}
