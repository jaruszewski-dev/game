import { use, useEffect, useLayoutEffect, useRef } from 'react';
import { type InstancedMesh, Object3D } from 'three';
import { loadModel, type ModelId, type ModelPart } from './models';

export type Placement = {
  x: number;
  z: number;
  /** Wysokość podłoża; na mapie zawsze 0. */
  y?: number;
  /** Obrót wokół osi pionowej w radianach. */
  rotation?: number;
  scale?: number;
};

type ModelInstancesProps = {
  id: ModelId;
  variant: number;
  placements: readonly Placement[];
};

/** Wszystkie egzemplarze jednego wariantu modelu. */
export function ModelInstances({ id, variant, placements }: ModelInstancesProps) {
  const parts = use(loadModel(id, variant));
  return parts.map((part) => (
    <PartInstances key={part.geometry.uuid} part={part} placements={placements} />
  ));
}

function PartInstances({
  part: { geometry, material },
  placements,
}: {
  part: ModelPart;
  placements: readonly Placement[];
}) {
  const mesh = useRef<InstancedMesh>(null);

  useLayoutEffect(() => {
    if (!mesh.current) return;
    const helper = new Object3D();
    for (const [index, { x, y = 0, z, rotation = 0, scale = 1 }] of placements.entries()) {
      helper.position.set(x, y, z);
      helper.rotation.y = rotation;
      helper.scale.setScalar(scale);
      helper.updateMatrix();
      mesh.current.setMatrixAt(index, helper.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [placements]);

  // Zwalnia pamięć karty graficznej. Geometria zostaje w pamięci podręcznej i przy następnym
  // użyciu three wyśle ją ponownie.
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  // Liczba egzemplarzy jest stała dla siatki, więc jej zmiana tworzy nową.
  return (
    <instancedMesh
      key={placements.length}
      ref={mesh}
      args={[geometry, material, placements.length]}
      castShadow
      receiveShadow
    />
  );
}
