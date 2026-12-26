import { Color } from 'three';
import { distanceOutside, type GroundBounds } from './grid';
import { PALETTE } from './palette';

/** Śnieg na mapie leży między 0 a tą wysokością; obiekty stawiamy na 0, lekko w śniegu. */
export const MAX_GROUND_RELIEF = 0.15;

/** Jak daleko za mapę sięga krajobraz. */
const LANDSCAPE_MARGIN = 150;
/** Kamera podglądów nie odjeżdża tak daleko, a kamera gry jest tam już wysoko nad górami. */
const MOUNTAINS_START = 50;
const MOUNTAIN_HEIGHT = 24;
/** Wzgórza są łagodniejsze niż najniższy kąt kamery, więc nigdy jej nie zasłonią. */
const HILL_SLOPE = 0.09;

/** Powtarzalna liczba z zakresu [0, 1) dla pary współrzędnych. */
function hash(x: number, z: number, seed: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.min(Math.max((value - from) / (to - from), 0), 1);
  return t * t * (3 - 2 * t);
}

/** Gładki szum z zakresu [0, 1). */
function noise(x: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const tx = smoothstep(0, 1, x - x0);
  const tz = smoothstep(0, 1, z - z0);
  return mix(
    mix(hash(x0, z0, seed), hash(x0 + 1, z0, seed), tx),
    mix(hash(x0, z0 + 1, seed), hash(x0 + 1, z0 + 1, seed), tx),
    tz,
  );
}

/** Wysokość śniegu, tylko do wyglądu: logika gry traktuje ziemię jako płaską. */
export function terrainHeight(x: number, z: number, bounds: GroundBounds): number {
  const relief =
    MAX_GROUND_RELIEF * (0.75 * noise(x * 0.22, z * 0.22, 1) + 0.25 * noise(x * 0.9, z * 0.9, 2));
  const outside = distanceOutside({ x, z }, bounds);
  if (outside === 0) return relief;

  const bank =
    smoothstep(0, 1, outside) *
    (1 - 0.7 * smoothstep(1, 5, outside)) *
    mix(0.55, 1.15, noise(x * 0.4, z * 0.4, 3));
  const hills = Math.min(outside, MOUNTAINS_START) * HILL_SLOPE * noise(x * 0.075, z * 0.075, 4);
  const ridge = 1 - Math.abs(2 * noise(x * 0.028, z * 0.028, 5) - 1);
  const mountains =
    smoothstep(MOUNTAINS_START, MOUNTAINS_START + 50, outside) *
    MOUNTAIN_HEIGHT *
    (0.75 * ridge * ridge + 0.25 * noise(x * 0.09, z * 0.09, 6));
  return relief + bank + hills + mountains;
}

type Vertex = readonly [x: number, y: number, z: number];

function groundVertex(x: number, z: number, cellSize: number, bounds: GroundBounds): Vertex {
  const seedX = Math.round(x * 8);
  const seedZ = Math.round(z * 8);
  const shiftedX = x + (hash(seedX, seedZ, 7) - 0.5) * 0.4 * cellSize;
  const shiftedZ = z + (hash(seedX, seedZ, 8) - 0.5) * 0.4 * cellSize;
  return [shiftedX, terrainHeight(shiftedX, shiftedZ, bounds), shiftedZ];
}

export type TerrainMesh = {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
};

/** Trójkąty bez wspólnych wierzchołków: każdy ma jeden kolor i jedną normalną (low-poly). */
export function buildTerrain(bounds: GroundBounds): TerrainMesh {
  const width = Math.round(bounds.maxX - bounds.minX);
  const depth = Math.round(bounds.maxZ - bounds.minZ);

  // Mapa: siatka co kafelek, z lekko poprzesuwanymi wierzchołkami.
  const field = Array.from({ length: depth + 1 }, (_, row) =>
    Array.from({ length: width + 1 }, (_, column) =>
      groundVertex(bounds.minX + column, bounds.minZ + row, 1, bounds),
    ),
  );

  // Okolica: pierścienie wokół mapy, coraz szersze i coraz bardziej okrągłe.
  const edge = [
    ...Array.from({ length: width }, (_, i) => ({ column: i, row: 0, turn: i / width })),
    ...Array.from({ length: depth }, (_, i) => ({ column: width, row: i, turn: 1 + i / depth })),
    ...Array.from({ length: width }, (_, i) => ({
      column: width - i,
      row: depth,
      turn: 2 + i / width,
    })),
    ...Array.from({ length: depth }, (_, i) => ({
      column: 0,
      row: depth - i,
      turn: 3 + i / depth,
    })),
  ];
  const rings = [edge.map(({ column, row }) => field[row]?.[column])];
  for (let step = 0.9, distance = step; distance < LANDSCAPE_MARGIN; distance += step) {
    rings.push(
      edge.map(({ column, row, turn }) => {
        // Od -45 stopni w rogu północno-zachodnim, zgodnie z ruchem wskazówek zegara.
        const angle = (turn - 0.5) * (Math.PI / 2);
        const x = bounds.minX + column + distance * Math.sin(angle);
        const z = bounds.minZ + row - distance * Math.cos(angle);
        return groundVertex(x, z, step, bounds);
      }),
    );
    step *= 1.075;
  }

  const cells = width * depth + (rings.length - 1) * edge.length;
  const positions = new Float32Array(cells * 18);
  const normals = new Float32Array(cells * 18);
  const colors = new Float32Array(cells * 18);

  const snow = new Color(PALETTE.snow);
  const shade = new Color(PALETTE.snowShade);
  const deep = new Color(PALETTE.snowDeep);
  const rock = new Color(PALETTE.rock);
  const color = new Color();
  let offset = 0;

  const addTriangle = (a: Vertex, b: Vertex, c: Vertex, random: number) => {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);

    const centerX = (a[0] + b[0] + c[0]) / 3;
    const centerZ = (a[2] + b[2] + c[2]) / 3;
    const outside = distanceOutside({ x: centerX, z: centerZ }, bounds);
    const drift = smoothstep(0.35, 0.8, noise(centerX * 0.13, centerZ * 0.13, 9));
    color
      .copy(snow)
      .lerp(shade, Math.min(0.6 * drift + 0.4 * random, 1))
      .lerp(deep, 0.45 * smoothstep(0, 5, outside))
      .lerp(rock, (1 - smoothstep(0.66, 0.82, ny / length)) * smoothstep(40, 60, outside));

    for (const vertex of [a, b, c]) {
      positions.set(vertex, offset);
      normals.set([nx / length, ny / length, nz / length], offset);
      colors.set([color.r, color.g, color.b], offset);
      offset += 3;
    }
  };

  /** Narożniki czworokąta podajemy zgodnie z ruchem wskazówek zegara, patrząc z góry. */
  const addCell = (a?: Vertex, b?: Vertex, c?: Vertex, d?: Vertex) => {
    if (!a || !b || !c || !d) return;
    const first = hash(offset, 0, 10);
    const second = hash(offset, 0, 11);
    if (hash(offset, 0, 12) < 0.5) {
      addTriangle(a, d, c, first);
      addTriangle(a, c, b, second);
    } else {
      addTriangle(a, d, b, first);
      addTriangle(b, d, c, second);
    }
  };

  for (let row = 0; row < depth; row++) {
    for (let column = 0; column < width; column++) {
      addCell(
        field[row]?.[column],
        field[row]?.[column + 1],
        field[row + 1]?.[column + 1],
        field[row + 1]?.[column],
      );
    }
  }
  for (let ring = 1; ring < rings.length; ring++) {
    for (let i = 0; i < edge.length; i++) {
      const next = (i + 1) % edge.length;
      addCell(rings[ring]?.[i], rings[ring]?.[next], rings[ring - 1]?.[next], rings[ring - 1]?.[i]);
    }
  }

  return { positions, normals, colors };
}
