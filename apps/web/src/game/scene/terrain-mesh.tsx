import { useMemo } from 'react';
import type { GroundBounds } from './grid';
import { buildTerrain } from './terrain';

export function TerrainMesh({ bounds }: { bounds: GroundBounds }) {
  const { positions, normals, colors } = useMemo(() => buildTerrain(bounds), [bounds]);

  return (
    <mesh castShadow receiveShadow>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-normal" args={[normals, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <meshLambertMaterial vertexColors />
    </mesh>
  );
}
