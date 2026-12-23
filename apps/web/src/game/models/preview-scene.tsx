'use client';

import { Html } from '@react-three/drei';
import type { GroundBounds } from '../scene/grid';
import { SceneCanvas } from '../scene/scene-canvas';
import { ModelInstances } from './model-instances';
import type { ModelId } from './models';

/** Modele stojące w jednym punkcie, na przykład roślina na grządce. */
export type PreviewCell = { caption: string; models: readonly { id: ModelId; variant: number }[] };
export type PreviewRow = { name: string; cells: readonly PreviewCell[] };

const SPACING = { x: 2.2, z: 2.8 };
/** Etykiety zostają pod przełącznikiem języka i opisem strony. */
const LABEL_LAYER = [5, 0];

type PreviewSceneProps = {
  label: string;
  /** Od najbliższego rzędu do najdalszego. */
  rows: readonly PreviewRow[];
};

/** Każdy model w osobnym rzędzie, warianty i etapy obok siebie. */
export default function PreviewScene({ label, rows }: PreviewSceneProps) {
  const columns = Math.max(...rows.map(({ cells }) => cells.length));
  const width = (columns - 1) * SPACING.x;
  const depth = (rows.length - 1) * SPACING.z;
  const bounds: GroundBounds = {
    minX: -3,
    maxX: Math.ceil(width) + 3,
    minZ: -3,
    maxZ: Math.ceil(depth) + 3,
  };

  return (
    <SceneCanvas
      label={label}
      bounds={bounds}
      target={{ x: width / 2 - 0.4, z: depth / 2 + 0.4 }}
      view={{ distance: 13, polarAngle: 0.92, azimuth: 0 }}
    >
      {rows.map(({ name, cells }, row) => {
        const z = depth - row * SPACING.z;
        return (
          <group key={name}>
            <Html position={[-1.6, 0.2, z]} center zIndexRange={LABEL_LAYER}>
              <span className="whitespace-nowrap rounded bg-slate-900/80 px-2 py-1 font-semibold text-sm text-white">
                {name}
              </span>
            </Html>
            {cells.map(({ caption, models }, column) => {
              const x = column * SPACING.x;
              return (
                <group key={caption}>
                  {models.map(({ id, variant }) => (
                    <ModelInstances key={id} id={id} variant={variant} placements={[{ x, z }]} />
                  ))}
                  <Html position={[x, 0.1, z + 0.8]} center zIndexRange={LABEL_LAYER}>
                    <span className="whitespace-nowrap rounded bg-white/80 px-1.5 text-slate-900 text-xs">
                      {caption}
                    </span>
                  </Html>
                </group>
              );
            })}
          </group>
        );
      })}
    </SceneCanvas>
  );
}
