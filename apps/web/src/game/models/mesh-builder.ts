import { BufferAttribute, BufferGeometry, Color, Vector3 } from 'three';

/** Zamknięty obwód; kolejne punkty idą od osi X w stronę osi Z. */
export type Ring = readonly Vector3[];

type RingOptions = {
  y: number;
  /** Jeden promień albo promień każdego punktu osobno. */
  radius: number | ((index: number) => number);
  sides: number;
  center?: { x: number; z: number };
  /** Obrót w radianach. */
  turn?: number;
  /** Przesunięcie pojedynczych punktów w pionie. */
  lift?: (index: number) => number;
};

export function ring({ y, radius, sides, center, turn = 0, lift }: RingOptions): Ring {
  return Array.from({ length: sides }, (_, i) => {
    const angle = turn + (i / sides) * Math.PI * 2;
    const r = typeof radius === 'number' ? radius : radius(i);
    return new Vector3(
      (center?.x ?? 0) + r * Math.cos(angle),
      y + (lift?.(i) ?? 0),
      (center?.z ?? 0) + r * Math.sin(angle),
    );
  });
}

export const TURN = Math.PI * 2;

export const polar = (angle: number, radius: number, y: number) =>
  new Vector3(radius * Math.cos(angle), y, radius * Math.sin(angle));

const UP = new Vector3(0, 1, 0);

/** Przekrój rurki prostopadły do `direction`. */
function crossSection(
  center: Vector3,
  direction: Vector3,
  radius: number,
  sides: number,
  flatness: number,
): Ring {
  const side = new Vector3().crossVectors(direction, UP);
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
  side.normalize();
  const over = new Vector3().crossVectors(side, direction).normalize();
  // Pół boku obrotu: przy czterech bokach jedna ścianka leży płasko na wierzchu.
  return Array.from({ length: sides }, (_, i) => {
    const angle = ((i + 0.5) / sides) * Math.PI * 2;
    return center
      .clone()
      .addScaledVector(side, radius * Math.cos(angle))
      .addScaledVector(over, radius * flatness * Math.sin(angle));
  });
}

/**
 * Składa cały model w jedną geometrię z kolorami w wierzchołkach. Każdy trójkąt ma własną
 * normalną i jeden kolor, tak samo jak teren (low-poly).
 */
export class MeshBuilder {
  readonly #positions: number[] = [];
  readonly #normals: number[] = [];
  readonly #colors: number[] = [];
  readonly #palette = new Map<string, Color>();

  /** Wierzchołki przeciwnie do ruchu wskazówek zegara, patrząc od zewnątrz. */
  triangle(a: Vector3, b: Vector3, c: Vector3, color: string): void {
    const normal = new Vector3().subVectors(b, a).cross(new Vector3().subVectors(c, a)).normalize();
    let rgb = this.#palette.get(color);
    if (!rgb) {
      rgb = new Color(color);
      this.#palette.set(color, rgb);
    }
    for (const vertex of [a, b, c]) {
      this.#positions.push(vertex.x, vertex.y, vertex.z);
      this.#normals.push(normal.x, normal.y, normal.z);
      this.#colors.push(rgb.r, rgb.g, rgb.b);
    }
  }

  /** Ściana boczna między dwoma obwodami o tej samej liczbie punktów. */
  band(lower: Ring, upper: Ring, color: string): void {
    lower.forEach((a, i) => {
      const next = (i + 1) % lower.length;
      const b = lower[next];
      const c = upper[next];
      const d = upper[i];
      if (!b || !c || !d) throw new Error('Obwody mają różną liczbę punktów');
      this.triangle(a, d, b, color);
      this.triangle(b, d, c, color);
    });
  }

  /** Czubek nad obwodem. */
  tip(base: Ring, apex: Vector3, color: string): void {
    base.forEach((a, i) => {
      this.triangle(a, apex, base[(i + 1) % base.length] ?? a, color);
    });
  }

  /** Spód zbiegający się do punktu. */
  underside(rim: Ring, center: Vector3, color: string): void {
    rim.forEach((a, i) => {
      this.triangle(a, rim[(i + 1) % rim.length] ?? a, center, color);
    });
  }

  /**
   * Zwężająca się rurka wzdłuż łamanej (pień, gałąź, źdźbło). Promienie podajemy dla
   * wszystkich punktów oprócz ostatniego, bo tam rurka kończy się szpicem.
   */
  tube(
    path: readonly Vector3[],
    radii: readonly number[],
    color: string,
    { sides = 4, flatness = 1 }: { sides?: number; flatness?: number } = {},
  ): void {
    const end = path.at(-1);
    if (!end || radii.length !== path.length - 1) throw new Error('Niezgodna długość łamanej');
    const rings = radii.map((radius, i) => {
      const from = path[Math.max(i - 1, 0)] ?? end;
      const to = path[i + 1] ?? end;
      const direction = new Vector3().subVectors(to, from).normalize();
      return crossSection(path[i] ?? end, direction, radius, sides, flatness);
    });
    rings.forEach((lower, i) => {
      const upper = rings[i + 1];
      if (upper) this.band(lower, upper, color);
      else this.tip(lower, end, color);
    });
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    const add = (name: string, values: number[]) =>
      geometry.setAttribute(name, new BufferAttribute(new Float32Array(values), 3));
    add('position', this.#positions);
    add('normal', this.#normals);
    add('color', this.#colors);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
  }
}
