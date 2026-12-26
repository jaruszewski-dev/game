import { Vector3 } from 'three';
import { PALETTE } from '../scene/palette';
import { MeshBuilder, TURN } from './mesh-builder';
import type { Random } from './random';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Bryły o prostych ścianach: podajemy kształt, a stronę ścianki wybiera kierunek na zewnątrz. */
export class BlockBuilder extends MeshBuilder {
  /** Wypukły wielokąt; `outward` wskazuje, z której strony go widać. */
  face(points: readonly Vector3[], outward: Vector3, color: string): void {
    const [a, b, c] = points;
    if (!a || !b || !c) return;
    const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a));
    const ordered = normal.dot(outward) < 0 ? [...points].reverse() : points;
    const first = ordered[0] ?? a;
    for (let i = 1; i < ordered.length - 1; i++) {
      this.triangle(first, ordered[i] ?? a, ordered[i + 1] ?? a, color);
    }
  }

  /** Graniastosłup: `profile` przesunięty o `along`. Wklęsłe profile tylko bez denek. */
  prism(
    profile: readonly Vector3[],
    along: Vector3,
    color: string | ((side: number) => string),
    caps: string | null,
  ): void {
    const center = profile
      .reduce((sum, point) => sum.add(point), v(0, 0, 0))
      .divideScalar(profile.length);
    profile.forEach((a, i) => {
      const b = profile[(i + 1) % profile.length] ?? a;
      const outward = a.clone().add(b).multiplyScalar(0.5).sub(center);
      this.face(
        [a, b, b.clone().add(along), a.clone().add(along)],
        outward,
        typeof color === 'string' ? color : color(i),
      );
    });
    if (!caps) return;
    this.face(profile, along.clone().negate(), caps);
    this.face(
      profile.map((point) => point.clone().add(along)),
      along,
      caps,
    );
  }

  box(from: Vector3, to: Vector3, color: string, top = color): void {
    this.prism(
      [
        v(from.x, from.y, from.z),
        v(to.x, from.y, from.z),
        v(to.x, to.y, from.z),
        v(from.x, to.y, from.z),
      ],
      v(0, 0, to.z - from.z),
      (side) => (side === 2 ? top : color),
      color,
    );
  }

  /** Bal o sześciokątnym przekroju z jasnymi końcami. */
  log(from: Vector3, along: Vector3, radius: number, color: string, end: string): void {
    const side = v(along.z, 0, -along.x).normalize();
    const profile = Array.from({ length: 6 }, (_, i) => {
      const angle = (i / 6) * Math.PI * 2;
      return from
        .clone()
        .addScaledVector(side, radius * Math.cos(angle))
        .add(v(0, radius * Math.sin(angle), 0));
    });
    this.prism(profile, along, color, end);
  }

  /** Poduszka śniegu na prostokącie: zaokrąglone brzegi i nierówny wierzch. */
  snowPad(from: Vector3, to: Vector3, height: number, random: Random): void {
    const at = (inset: number, y: number) => {
      const dx = (to.x - from.x) * inset;
      const dz = (to.z - from.z) * inset;
      return [
        v(to.x - dx, y, to.z - dz),
        v(from.x + dx, y, to.z - dz),
        v(from.x + dx, y, from.z + dz),
        v(to.x - dx, y, from.z + dz),
      ];
    };
    const foot = at(0, from.y);
    const shoulder = at(0.06, from.y + height * random.between(0.55, 0.75));
    this.band(foot, shoulder, PALETTE.snow);
    const middle = v(
      (from.x + to.x) / 2 + (to.x - from.x) * random.between(-0.12, 0.12),
      from.y + height,
      (from.z + to.z) / 2,
    );
    this.tip(shoulder, middle, PALETTE.snow);
  }
  /** Walec albo stożek ścięty; promienie i kolory denek podajemy dla początku i końca. */
  drum(
    from: Vector3,
    along: Vector3,
    [startRadius, endRadius]: readonly [number, number],
    sides: number,
    color: string,
    [startCap, endCap]: readonly [string | null, string | null],
  ): void {
    const axis = along.clone().normalize();
    const side = v(axis.z, 0, -axis.x);
    const circle = (center: Vector3, radius: number) =>
      Array.from({ length: sides }, (_, i) => {
        const angle = ((i + 0.5) / sides) * TURN;
        return center
          .clone()
          .addScaledVector(side, radius * Math.cos(angle))
          .add(v(0, radius * Math.sin(angle), 0));
      });
    const end = from.clone().add(along);
    const start = circle(from, startRadius);
    const finish = circle(end, endRadius);
    start.forEach((a, i) => {
      const next = (i + 1) % sides;
      const b = start[next] ?? a;
      const outward = a.clone().add(b).multiplyScalar(0.5).sub(from);
      this.face([a, b, finish[next] ?? a, finish[i] ?? a], outward, color);
    });
    if (startCap) this.face(start, axis.clone().negate(), startCap);
    if (endCap) this.face(finish, axis, endCap);
  }

  /**
   * Obły blok o wypukłym przekroju bocznym [z, y], symetryczny względem x = 0. Krawędzie boków
   * są ścięte o `bevel`, a przekrój w środku o tyle samo szerszy.
   */
  bevelled(
    profile: readonly (readonly [number, number])[],
    half: number,
    bevel: number,
    color: string,
  ): void {
    const middle = offsetProfile(profile, bevel);
    const at = (x: number, points: readonly (readonly [number, number])[]) =>
      points.map(([z, y]) => v(x, y, z));
    const center = at(0, profile)
      .reduce((sum, point) => sum.add(point), v(0, 0, 0))
      .divideScalar(profile.length);
    const rings = [
      at(-half, profile),
      at(bevel - half, middle),
      at(half - bevel, middle),
      at(half, profile),
    ];
    for (const [r, left] of rings.slice(0, -1).entries()) {
      const right = rings[r + 1] ?? left;
      left.forEach((a, i) => {
        const next = (i + 1) % left.length;
        const corners = [a, left[next] ?? a, right[next] ?? a, right[i] ?? a];
        const outward = corners
          .reduce((sum, point) => sum.add(point), v(0, 0, 0))
          .divideScalar(4)
          .sub(center)
          .setX(0);
        this.face(corners, outward, color);
      });
    }
    this.face(rings[0] ?? [], v(-1, 0, 0), color);
    this.face(rings[3] ?? [], v(1, 0, 0), color);
  }
}

/** Wypukły wielokąt powiększony tak, że każdy bok odsuwa się na zewnątrz o `distance`. */
function offsetProfile(
  profile: readonly (readonly [number, number])[],
  distance: number,
): [number, number][] {
  const count = profile.length;
  const point = (i: number) => profile[(i + count) % count] ?? ([0, 0] as const);
  // Pole ze znakiem mówi, w którą stronę obiegamy wielokąt.
  const area = profile.reduce(
    (sum, [z, y], i) => sum + z * point(i + 1)[1] - point(i + 1)[0] * y,
    0,
  );
  const normal = (i: number) => {
    const [z0, y0] = point(i);
    const [z1, y1] = point(i + 1);
    const length = Math.hypot(z1 - z0, y1 - y0) * Math.sign(area);
    return [(y1 - y0) / length, (z0 - z1) / length] as const;
  };
  return profile.map(([z, y], i) => {
    const a = normal(i - 1);
    const b = normal(i);
    const reach = distance / (1 + a[0] * b[0] + a[1] * b[1]);
    return [z + (a[0] + b[0]) * reach, y + (a[1] + b[1]) * reach];
  });
}
