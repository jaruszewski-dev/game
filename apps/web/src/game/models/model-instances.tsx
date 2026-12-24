import { memo, use, useEffect, useLayoutEffect, useRef } from 'react';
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

const samePlacement = (a: Placement, b: Placement | undefined) =>
  a.x === b?.x && a.y === b.y && a.z === b.z && a.rotation === b.rotation && a.scale === b.scale;

const sameProps = (a: ModelInstancesProps, b: ModelInstancesProps) =>
  a.id === b.id &&
  a.variant === b.variant &&
  a.placements.length === b.placements.length &&
  a.placements.every((placement, index) => samePlacement(placement, b.placements[index]));

/**
 * Wszystkie egzemplarze jednego wariantu modelu. Porównuje położenia co do wartości, więc nowa,
 * ale taka sama lista nic nie kosztuje. Pusta lista nic nie rysuje, a wariant zostaje gotowy.
 */
export const ModelInstances = memo(function ModelInstances({
  id,
  variant,
  placements,
}: ModelInstancesProps) {
  const parts = use(loadModel(id, variant));
  return parts.map((part) => (
    <PartInstances
      key={part.geometry.uuid}
      name={`${id}/${variant}`}
      part={part}
      placements={placements}
    />
  ));
}, sameProps);

function PartInstances({
  name,
  part: { geometry, material },
  placements,
}: {
  name: string;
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

  if (placements.length === 0) return null;

  // Liczba egzemplarzy jest stała dla siatki, więc jej zmiana tworzy nową.
  return (
    <instancedMesh
      key={placements.length}
      ref={mesh}
      name={name}
      args={[geometry, material, placements.length]}
      castShadow
      receiveShadow
    />
  );
}
