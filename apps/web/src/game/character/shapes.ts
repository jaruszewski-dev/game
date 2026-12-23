import { Vector3 } from 'three';
import { type MeshBuilder, type Ring, ring } from '../models/mesh-builder';

type OvalOptions = { x?: number; z?: number; sides?: number };

/** Poziomy obwód o osobnym promieniu na boki (`rx`) i w głąb (`rz`), płaską ścianką do przodu. */
export function oval(
  y: number,
  rx: number,
  rz = rx,
  { x = 0, z = 0, sides = 8 }: OvalOptions = {},
): Ring {
  const turn = Math.PI / 2 + Math.PI / sides;
  return ring({ y, radius: 1, sides, turn }).map(
    (point) => new Vector3(x + point.x * rx, y, z + point.z * rz),
  );
}

const middleOf = (points: Ring) =>
  points.reduce((sum, point) => sum.add(point), new Vector3()).divideScalar(points.length);

/** Zamknięta bryła z obwodów ułożonych od dołu. Kolor podajemy dla każdego pasa między nimi. */
export function solid(
  mesh: MeshBuilder,
  rings: readonly Ring[],
  colors: string | readonly string[],
): void {
  const colorAt = (i: number) => (typeof colors === 'string' ? colors : (colors[i] ?? ''));
  const first = rings[0];
  const last = rings.at(-1);
  if (!first || !last) throw new Error('Bryła bez obwodów');
  mesh.underside(first, middleOf(first), colorAt(0));
  for (let i = 1; i < rings.length; i++) {
    mesh.band(rings[i - 1] ?? first, rings[i] ?? last, colorAt(i - 1));
  }
  mesh.tip(last, middleOf(last), colorAt(rings.length - 2));
}

/** Bryłka zbliżona do kuli. */
export function blob(
  mesh: MeshBuilder,
  center: Vector3,
  radius: number,
  color: string,
  { sides = 6, height = radius }: { sides?: number; height?: number } = {},
): void {
  const { x, y, z } = center;
  const at = (level: number, scale: number) =>
    oval(y + height * level, radius * scale, radius * scale, { x, z, sides });
  solid(mesh, [at(-0.85, 0.5), at(-0.3, 0.96), at(0.35, 0.94), at(0.88, 0.48)], color);
}

export function box(
  mesh: MeshBuilder,
  center: Vector3,
  size: readonly [width: number, height: number, depth: number],
  color: string,
): void {
  const [w, h, d] = [size[0] / 2, size[1] / 2, size[2] / 2];
  const at = (y: number) =>
    (
      [
        [w, -d],
        [w, d],
        [-w, d],
        [-w, -d],
      ] as const
    ).map(([x, z]) => new Vector3(center.x + x, y, center.z + z));
  solid(mesh, [at(center.y - h), at(center.y + h)], color);
}

/** Pikowany rękaw lub tułów: miękkie wałki rozdzielone ciemnym szwem. */
export function quilted(
  mesh: MeshBuilder,
  { from, to, rows, seam }: { from: number; to: number; rows: number; seam: number },
  at: (y: number, puff: number) => Ring,
  colors: { cloth: string; seam: string },
): void {
  const step = (to - from) / rows;
  const rings: Ring[] = [];
  const bands: string[] = [];
  for (let row = 0; row < rows; row++) {
    const bottom = from + row * step;
    rings.push(
      at(bottom + seam, 0.94),
      at(bottom + (step + seam) * 0.5, 1.05),
      at(bottom + step, 0.94),
    );
    bands.push(colors.cloth, colors.cloth, colors.seam);
  }
  solid(mesh, rings, bands);
}
