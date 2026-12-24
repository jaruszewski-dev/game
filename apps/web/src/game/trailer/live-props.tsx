import { useFrame } from '@react-three/fiber';
import { use, useMemo, useRef } from 'react';
import { type InstancedMesh, Matrix4, Object3D, Sphere, Vector3 } from 'three';
import { loadModel, type ModelId } from '../models/models';
import type { StageClock } from './stage-clock';
import type { Cue } from './timeline';

export type Pose = {
  x: number;
  y?: number;
  z: number;
  rotation?: number;
  scale?: number;
  /** Przewrócenie o `angle` w stronę `towards` (radiany, 0 to południe). */
  tilt?: { angle: number; towards: number };
};

export type LiveProp = {
  id: ModelId;
  variant: number;
  /** `null`: w tej chwili nie ma go w kadrze. */
  pose(cue: Cue): Pose | null;
};

const HIDDEN = new Matrix4().makeScale(0, 0, 0);
/** Scena jest mała, więc jedna kula obejmuje wszystko i nic nie znika na brzegu kadru. */
const EVERYWHERE = new Sphere(new Vector3(), 100);

/** Modele, które rosną, przewracają się i znikają. Nieruchome rysuje `ModelInstances`. */
export function LiveProps({ props, clock }: { props: readonly LiveProp[]; clock: StageClock }) {
  const groups = useMemo(() => {
    const byModel = new Map<string, LiveProp[]>();
    for (const prop of props) {
      const key = `${prop.id}/${prop.variant}`;
      byModel.set(key, [...(byModel.get(key) ?? []), prop]);
    }
    return byModel;
  }, [props]);
  return [...groups].map(([key, items]) => <Group key={key} items={items} clock={clock} />);
}

function Group({ items, clock }: { items: readonly LiveProp[]; clock: StageClock }) {
  const [first] = items;
  if (!first) throw new Error('Pusta grupa modeli');
  const parts = use(loadModel(first.id, first.variant));
  const meshes = useRef<(InstancedMesh | null)[]>([]);

  useFrame(() => {
    const helper = new Object3D();
    const axis = new Vector3();
    items.forEach((item, index) => {
      const pose = item.pose(clock.cue);
      if (pose) {
        const { x, y = 0, z, rotation = 0, scale = 1, tilt } = pose;
        helper.position.set(x, y, z);
        helper.rotation.set(0, rotation, 0);
        if (tilt) {
          axis.set(Math.cos(tilt.towards), 0, -Math.sin(tilt.towards));
          helper.rotateOnWorldAxis(axis, tilt.angle);
        }
        helper.scale.setScalar(scale);
        helper.updateMatrix();
      }
      const matrix = pose && (pose.scale ?? 1) > 0.001 ? helper.matrix : HIDDEN;
      for (const mesh of meshes.current) mesh?.setMatrixAt(index, matrix);
    });
    for (const mesh of meshes.current) if (mesh) mesh.instanceMatrix.needsUpdate = true;
  });

  return parts.map(({ geometry, material }, index) => (
    <instancedMesh
      key={geometry.uuid}
      ref={(mesh) => {
        meshes.current[index] = mesh;
        if (mesh) mesh.boundingSphere = EVERYWHERE;
      }}
      args={[geometry, material, items.length]}
      castShadow
      receiveShadow
      dispose={null}
    />
  ));
}
