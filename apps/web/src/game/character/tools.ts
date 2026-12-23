import { type BufferGeometry, Vector3 } from 'three';
import { MeshBuilder } from '../models/mesh-builder';
import { PALETTE } from '../scene/palette';
import { blob, box, oval, solid } from './shapes';

export type ToolId = 'axe' | 'hoe' | 'scythe' | 'seedBag';

/**
 * Trzonek idzie wzdłuż +Y, a ostrze wskazuje +Z. Punkt (0, 0, 0) to chwyt lewej dłoni.
 * Woreczek z nasionami nie ma trzonka: wisi tak, jak go narysowano.
 */
const TOOLS: Readonly<Record<ToolId, (mesh: MeshBuilder) => void>> = {
  axe(mesh) {
    addHandle(mesh, -0.07, 0.44);
    addBlade(mesh, [
      { z: -0.045, low: 0.355, high: 0.415, thickness: 0.026 },
      { z: 0.03, low: 0.355, high: 0.415, thickness: 0.024 },
      { z: 0.095, low: 0.325, high: 0.44, thickness: 0.012 },
      { z: 0.13, low: 0.31, high: 0.45, thickness: 0.002 },
    ]);
  },
  hoe(mesh) {
    addHandle(mesh, -0.09, 0.5);
    addBlade(mesh, [
      { z: -0.02, low: 0.455, high: 0.49, thickness: 0.026 },
      { z: 0.05, low: 0.455, high: 0.48, thickness: 0.05 },
      { z: 0.125, low: 0.445, high: 0.465, thickness: 0.07 },
      { z: 0.16, low: 0.44, high: 0.445, thickness: 0.075 },
    ]);
  },
  scythe(mesh) {
    addHandle(mesh, -0.1, 0.75);
    addBlade(mesh, [
      { z: -0.03, low: 0.7, high: 0.76, thickness: 0.016 },
      { z: 0.1, low: 0.71, high: 0.78, thickness: 0.012 },
      { z: 0.24, low: 0.69, high: 0.75, thickness: 0.01 },
      { z: 0.37, low: 0.64, high: 0.68, thickness: 0.006 },
      { z: 0.45, low: 0.595, high: 0.605, thickness: 0.002 },
    ]);
  },
  seedBag(mesh) {
    const at = (y: number, radius: number) => oval(y, radius, radius * 0.8, { sides: 8 });
    solid(
      mesh,
      [at(-0.11, 0.05), at(-0.07, 0.092), at(0, 0.088), at(0.035, 0.07), at(0.06, 0.082)],
      [PALETTE.sack, PALETTE.sack, PALETTE.sack, PALETTE.leather],
    );
    blob(mesh, new Vector3(0, 0.058, 0), 0.066, PALETTE.dryGrassDark, { height: 0.024 });
  },
};

function addHandle(mesh: MeshBuilder, from: number, to: number): void {
  box(mesh, new Vector3(0, (from + to) / 2, 0), [0.032, to - from, 0.036], PALETTE.toolWood);
}

type BladeSection = { z: number; low: number; high: number; thickness: number };

/** Przekroje od obucha do krawędzi tnącej; ostatni pas jest jasny, bo naostrzony. */
function addBlade(mesh: MeshBuilder, sections: readonly BladeSection[]): void {
  const rings = sections.map(({ z, low, high, thickness }) => [
    new Vector3(thickness, low, z),
    new Vector3(thickness, high, z),
    new Vector3(-thickness, high, z),
    new Vector3(-thickness, low, z),
  ]);
  solid(
    mesh,
    rings.map((ring) => ring.toReversed()),
    sections
      .slice(1)
      .map((_, i, all) => (i === all.length - 1 ? PALETTE.toolEdge : PALETTE.toolSteel)),
  );
}

export function createToolGeometry(id: ToolId): BufferGeometry {
  const mesh = new MeshBuilder();
  TOOLS[id](mesh);
  return mesh.build();
}
