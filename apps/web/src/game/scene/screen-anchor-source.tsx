import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useState } from 'react';
import { Vector3 } from 'three';
import type { ScreenAnchors } from '../screen-anchors';
import { tileToWorld } from './grid';

/** Mówi elementom HTML, gdzie na ekranie są pola: po zamontowaniu sceny i w każdej klatce. */
export function ScreenAnchorSource({ anchors }: { anchors: ScreenAnchors }) {
  const get = useThree((state) => state.get);
  const [point] = useState(() => new Vector3());

  useLayoutEffect(() => {
    anchors.connect((tile, height) => {
      const { camera, size } = get();
      const { x, z } = tileToWorld(tile);
      camera.updateMatrixWorld();
      point.set(x, height, z).applyMatrix4(camera.matrixWorldInverse);
      if (point.z >= 0) return null;
      point.applyMatrix4(camera.projectionMatrix);
      return { x: ((point.x + 1) / 2) * size.width, y: ((1 - point.y) / 2) * size.height };
    });
    return () => anchors.connect(null);
  }, [anchors, get, point]);
  useFrame(anchors.update);

  return null;
}
