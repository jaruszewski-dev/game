import { Vector3 } from 'three';
import type { MeshBuilder } from '../models/mesh-builder';
import { PALETTE } from '../scene/palette';
import type { Hairstyle } from './appearance';
import { aroundHead, HEAD, headScale } from './head';
import { blob } from './shapes';

/** Jasność pasm. Właściwy kolor dokłada materiał włosów, więc zmienia się bez przebudowy bryły. */
export const STRAND = { light: '#ffffff', dark: '#dcdcdc' } as const;

type CapOptions = {
  /** Dolna krawędź włosów. `front` to 1 z przodu, 0 z boku i -1 z tyłu głowy. */
  hairline: (front: number, side: number) => number;
  /** Odstęp od głowy; `level` rośnie od 0 przy krawędzi do 1 przy czubku. */
  volume: (level: number, front: number, side: number) => number;
  crown: readonly [x: number, y: number, z: number];
  /** Wysokość, na której włosy zaczynają się zamykać ku czubkowi. */
  shoulder?: number;
};

const COLUMNS = 18;
const LEVELS = [0, 0.4, 0.75, 1] as const;

function addCap(
  mesh: MeshBuilder,
  { hairline, volume, crown, shoulder = HEAD.top + 0.002 }: CapOptions,
): void {
  const middle = (HEAD.bottom + HEAD.top) / 2;
  const columns = Array.from({ length: COLUMNS }, (_, i) => {
    const angle = ((i + 0.5) / COLUMNS) * Math.PI * 2;
    const [side, front] = [Math.cos(angle), Math.sin(angle)];
    const edge = hairline(front, side);
    // Poniżej połowy głowy włosy wiszą prosto, zamiast zwężać się razem z brodą.
    const outer = LEVELS.map((level) => {
      const y = edge + (shoulder - edge) * level;
      return aroundHead(angle, y, headScale(Math.max(y, middle)), volume(level, front, side));
    });
    return [aroundHead(angle, edge, headScale(edge), -0.012), ...outer];
  });
  const top = new Vector3(...crown);
  columns.forEach((column, i) => {
    const next = columns[(i + 1) % COLUMNS] ?? column;
    const color = i % 2 === 0 ? STRAND.light : STRAND.dark;
    for (let level = 1; level < column.length; level++) {
      const [a, b, c, d] = [column[level - 1], next[level - 1], next[level], column[level]];
      if (!a || !b || !c || !d) continue;
      mesh.triangle(a, d, b, color);
      mesh.triangle(b, d, c, color);
    }
    const [last, nextLast] = [column.at(-1), next.at(-1)];
    if (last && nextLast) mesh.triangle(last, top, nextLast, color);
  });
}

/** `accessories` to gumki i wstążki, które nie zmieniają koloru razem z włosami. */
type AddHair = (hair: MeshBuilder, accessories: MeshBuilder) => void;

const HAIR: Readonly<Record<Hairstyle, AddHair>> = {
  braids(hair, accessories) {
    addCap(hair, {
      // Przedziałek na środku: grzywka schodzi od niego na boki.
      hairline: (front, side) =>
        front > 0.45 ? 1.165 - Math.abs(side) * 0.075 : front > -0.35 ? 1.0 : 0.92,
      volume: (level, front, side) =>
        0.022 + 0.014 * Math.abs(side) * (1 - level) + (front > 0.45 ? 0.008 : 0),
      crown: [0, 1.252, -0.01],
    });
    for (const side of [1, -1]) {
      const at = (share: number) =>
        new Vector3(side * (0.19 + 0.022 * share), 0.985 - 0.27 * share, 0.05 + 0.105 * share);
      for (let i = 0; i < 4; i++) {
        blob(hair, at(i / 4), 0.052 - i * 0.003, i % 2 === 0 ? STRAND.light : STRAND.dark, {
          height: 0.046,
        });
      }
      blob(accessories, at(0.97), 0.036, PALETTE.scarfMustard, { height: 0.022 });
      blob(hair, at(1.13), 0.036, STRAND.light, { height: 0.04 });
    }
  },

  bun(hair, accessories) {
    addCap(hair, {
      hairline: (front) => (front > 0.45 ? 1.14 : front > -0.35 ? 1.045 : 0.925),
      volume: (level) => 0.018 + 0.006 * level,
      crown: [0, 1.25, -0.02],
    });
    blob(accessories, new Vector3(0, 1.245, -0.055), 0.07, PALETTE.scarfMustard, {
      sides: 8,
      height: 0.024,
    });
    blob(hair, new Vector3(0, 1.31, -0.06), 0.092, STRAND.light, { sides: 8, height: 0.075 });
  },

  bob(hair) {
    addCap(hair, {
      hairline: (front) => (front > 0.62 ? 1.118 : front > 0 ? 0.9 : 0.885),
      volume: (level, front) => 0.034 + (front > 0.62 ? 0 : 0.022 * (1 - level)),
      crown: [0, 1.262, 0],
    });
  },

  cropped(hair) {
    addCap(hair, {
      hairline: (front) => (front > 0.45 ? 1.145 : front > -0.35 ? 1.055 : 0.965),
      volume: (level, front) => 0.01 + 0.034 * level + (front > 0.45 ? 0.012 * level : 0),
      crown: [0, 1.262, 0.01],
      shoulder: 1.225,
    });
  },

  sideParted(hair) {
    addCap(hair, {
      hairline: (front, side) =>
        front > 0.45 ? 1.15 - 0.03 * side : front > -0.35 ? 1.035 : 0.935,
      // Włosy zaczesane na lewą stronę postaci.
      volume: (level, front, side) =>
        0.018 + 0.03 * level * (0.5 + 0.5 * side) + (front > 0.45 ? 0.034 * level : 0),
      crown: [0.05, 1.272, 0.02],
    });
    const lock = (x: number, y: number, z: number, radius: number, color: string) =>
      blob(hair, new Vector3(x, y, z), radius, color, { height: radius * 0.72 });
    lock(-0.045, 1.21, 0.125, 0.052, STRAND.dark);
    lock(0.03, 1.222, 0.13, 0.062, STRAND.light);
    lock(0.105, 1.205, 0.1, 0.056, STRAND.dark);
  },

  curly(hair) {
    addCap(hair, {
      hairline: (front) => (front > 0.45 ? 1.15 : front > -0.35 ? 1.05 : 0.94),
      volume: () => 0.016,
      crown: [0, 1.235, 0],
    });
    const rows = [
      { y: 1.17, count: 9, reach: 0.045, radius: 0.058 },
      { y: 1.235, count: 6, reach: -0.03, radius: 0.066 },
      { y: 1.07, count: 9, reach: 0.02, radius: 0.05 },
    ];
    for (const [row, { y, count, reach, radius }] of rows.entries()) {
      for (let i = 0; i < count; i++) {
        const angle = ((i + (row % 2) * 0.5) / count) * Math.PI * 2 + Math.PI / 2;
        // Niżej loki rosną tylko z boków i z tyłu, żeby nie zasłaniać twarzy.
        if (row === 2 && Math.sin(angle) > 0.4) continue;
        blob(
          hair,
          aroundHead(angle, y, headScale(y), reach - 0.012),
          radius,
          (i + row) % 2 === 0 ? STRAND.light : STRAND.dark,
          { sides: 5, height: radius * 0.85 },
        );
      }
    }
    blob(hair, new Vector3(0, 1.265, 0), 0.075, STRAND.light, { height: 0.055 });
  },
};

export function addHair(style: Hairstyle, hair: MeshBuilder, accessories: MeshBuilder): void {
  HAIR[style](hair, accessories);
}
