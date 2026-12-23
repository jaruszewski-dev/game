import { Vector3 } from 'three';
import type { GroundBounds } from './grid';
import { PALETTE } from './palette';

/** Niskie słońce na zachodzie: długie cienie i wyraźne ścianki śniegu. */
export const SUN_DIRECTION = new Vector3(-0.76, 0.37, -0.5).normalize();
const SUN_DISTANCE = 50;

export function Lights({ bounds }: { bounds: GroundBounds }) {
  const centerX = (bounds.minX + bounds.maxX) / 2;
  const centerZ = (bounds.minZ + bounds.maxZ) / 2;
  // Połowa przekątnej mapy z zapasem na zaspy.
  const range = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * 0.75;

  return (
    <>
      <hemisphereLight args={[PALETTE.skyLight, PALETTE.bounceLight, 2.35]} />
      <directionalLight
        color={PALETTE.sunLight}
        intensity={3.7}
        position={[
          centerX + SUN_DIRECTION.x * SUN_DISTANCE,
          SUN_DIRECTION.y * SUN_DISTANCE,
          centerZ + SUN_DIRECTION.z * SUN_DISTANCE,
        ]}
        target-position={[centerX, 0, centerZ]}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-normalBias={0.05}
      >
        <orthographicCamera attach="shadow-camera" args={[-range, range, range, -range, 1, 100]} />
      </directionalLight>
    </>
  );
}
