import { useMemo } from 'react';
import type { GroundBounds } from './grid';
import { buildTerrain } from './terrain';
import type { GroundHandlers } from './tile-pointer';

type TerrainMeshProps = { bounds: GroundBounds; groundHandlers?: GroundHandlers };

export function TerrainMesh({ bounds, groundHandlers }: TerrainMeshProps) {
  const { positions, normals, colors } = useMemo(() => buildTerrain(bounds), [bounds]);

  return (
    <mesh castShadow receiveShadow {...groundHandlers}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-normal" args={[normals, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <meshLambertMaterial vertexColors />
    </mesh>
  );
}
