import type { TilePosition } from '@osada/game-data';
import { useThree } from '@react-three/fiber';
import { type RefObject, useEffect } from 'react';
import { InstancedMesh, Vector3 } from 'three';
import { hasBed, useFarmStore } from '../farm-store';
import { BED_SOIL_HEIGHT } from '../models/bed';
import type { CameraView } from './camera-limits';
import { type GroundBounds, type GroundPoint, tileToWorld } from './grid';
import { terrainHeight } from './terrain';
import type { CharacterStatus } from './worker-character';

/** Podgląd sceny dla testów e2e, które klikają prawdziwą myszą. */
export type FarmTestHook = {
  selectedTile(): TilePosition | null;
  /** Środek pola (albo wierzchu grządki) na ekranie, w px okna przeglądarki. */
  tileToScreen(tile: TilePosition): { x: number; y: number };
  /** Ile egzemplarzy każdego modelu jest naprawdę w scenie, bez modeli z zerem. */
  modelCounts(): Record<string, number>;
  /** Położenie kamery; kąty liczone z tego, dokąd naprawdę patrzy, w radianach. */
  view(): CameraView & { target: GroundPoint };
  /** Gdzie postać naprawdę stoi i co robi. */
  character(): CharacterStatus | null;
  /** Wywołania rysowania w ostatniej klatce, razem z mapą cieni. */
  drawCalls(): number;
};

declare global {
  interface Window {
    __farmTest?: FarmTestHook;
  }
}

/** Montowany tylko przy DEV_PREVIEW=1. */
export function TestHook({
  bounds,
  characterStatus,
}: {
  bounds: GroundBounds;
  characterStatus: RefObject<CharacterStatus | null>;
}) {
  const get = useThree((state) => state.get);
  const store = useFarmStore();

  useEffect(() => {
    window.__farmTest = {
      selectedTile: () => store.getState().selectedTile,
      tileToScreen(tile) {
        const { camera, gl } = get();
        const { x, z } = tileToWorld(tile);
        camera.updateMatrixWorld();
        const isBed = hasBed(store.getState().farm?.objects, tile);
        const height = isBed ? BED_SOIL_HEIGHT : terrainHeight(x, z, bounds);
        const point = new Vector3(x, height, z).project(camera);
        const canvas = gl.domElement.getBoundingClientRect();
        return {
          x: canvas.left + ((point.x + 1) / 2) * canvas.width,
          y: canvas.top + ((1 - point.y) / 2) * canvas.height,
        };
      },
      view() {
        const { camera } = get();
        const direction = camera.getWorldDirection(new Vector3());
        // Cel to punkt ziemi na środku ekranu.
        const distance = camera.position.y / -direction.y;
        const target = camera.position.clone().addScaledVector(direction, distance);
        return {
          distance,
          polarAngle: Math.acos(-direction.y),
          azimuth: Math.atan2(-direction.x, -direction.z),
          // Bez szumu obliczeń, który na krawędzi wyprowadzałby cel poza mapę.
          target: { x: Number(target.x.toFixed(6)), z: Number(target.z.toFixed(6)) },
        };
      },
      character: () => characterStatus.current && { ...characterStatus.current },
      drawCalls: () => get().gl.info.render.calls,
      modelCounts() {
        // Model z kilku części ma kilka siatek o tej samej nazwie i liczbie egzemplarzy.
        const variants = new Map<string, number>();
        get().scene.traverse((object) => {
          if (object instanceof InstancedMesh) variants.set(object.name, object.count);
        });
        const counts: Record<string, number> = {};
        for (const [name, count] of variants) {
          const id = name.split('/')[0] ?? name;
          counts[id] = (counts[id] ?? 0) + count;
        }
        return counts;
      },
    };
    return () => {
      delete window.__farmTest;
    };
  }, [get, store, bounds, characterStatus]);

  return null;
}
