import { type BufferGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { MeshBuilder } from '../models/mesh-builder';
import { PALETTE } from '../scene/palette';
import type { Gender } from './appearance';
import { blob, solid } from './shapes';

export const HEAD = { bottom: 0.86, top: 1.21, width: 0.172, depth: 0.16 } as const;

/** Szerokość głowy na kolejnych wysokościach: 0 to broda, 1 to czubek. */
const PROFILE = [
  [0, 0.62],
  [0.13, 0.89],
  [0.36, 1],
  [0.64, 1],
  [0.84, 0.86],
  [1, 0.52],
] as const;

export function headScale(y: number): number {
  const t = (y - HEAD.bottom) / (HEAD.top - HEAD.bottom);
  let [fromT, fromScale]: readonly [number, number] = PROFILE[0];
  for (const [toT, toScale] of PROFILE) {
    if (t <= toT) {
      const share = toT === fromT ? 0 : Math.max(0, (t - fromT) / (toT - fromT));
      return fromScale + (toScale - fromScale) * share;
    }
    [fromT, fromScale] = [toT, toScale];
  }
  return fromScale;
}

/** Punkt na zaokrąglonym prostokącie wokół głowy. Kąt 90 stopni to przód. */
export function aroundHead(angle: number, y: number, scale: number, offset = 0): Vector3 {
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const corner = (Math.abs(cos) ** 2.6 + Math.abs(sin) ** 2.6) ** (-1 / 2.6);
  return new Vector3(
    cos * corner * (HEAD.width * scale + offset),
    y,
    sin * corner * (HEAD.depth * scale + offset),
  );
}

type Outline = readonly (readonly [x: number, y: number])[];

/** Płytka przyklejona do twarzy; punkty przeciwnie do ruchu wskazówek zegara, patrząc z przodu. */
function plate(
  mesh: MeshBuilder,
  face: Mesh,
  outline: Outline,
  thickness: number,
  color: string,
): void {
  const ray = new Raycaster();
  const front = outline.map(([x, y]) => {
    ray.set(new Vector3(x, y, 1), new Vector3(0, 0, -1));
    const hit = ray.intersectObject(face)[0];
    if (!hit) throw new Error('Płytka poza twarzą');
    return new Vector3(x, y, hit.point.z + thickness);
  });
  const back = front.map((point) => point.clone().setZ(point.z - thickness * 2));
  const middle = front
    .reduce((sum, point) => sum.add(point), new Vector3())
    .divideScalar(front.length);
  front.forEach((a, i) => {
    const next = (i + 1) % front.length;
    const b = front[next] ?? a;
    const c = back[i] ?? a;
    const d = back[next] ?? a;
    mesh.triangle(a, b, middle, color);
    mesh.triangle(a, c, b, color);
    mesh.triangle(b, c, d, color);
  });
}

const ellipse = (x: number, y: number, rx: number, ry: number, sides: number): Outline =>
  Array.from({ length: sides }, (_, i) => {
    const angle = ((i + 0.5) / sides) * Math.PI * 2;
    return [x + rx * Math.cos(angle), y + ry * Math.sin(angle)] as const;
  });

/** Odbicie na drugą połowę twarzy z zachowaniem kierunku obiegu. */
const mirrored = (outline: Outline): Outline => outline.map(([x, y]) => [-x, y] as const).reverse();

/** Głowa bez włosów. Brwi trafiają do `hair`, bo dzielą z włosami kolor. */
export function addHead(
  skin: MeshBuilder,
  hair: MeshBuilder,
  gender: Gender,
  browColor: string,
): void {
  const sides = 12;
  const rings = PROFILE.map(([t, scale]) => {
    const y = HEAD.bottom + t * (HEAD.top - HEAD.bottom);
    return Array.from({ length: sides }, (_, i) =>
      aroundHead(((i + 0.5) / sides) * Math.PI * 2, y, scale),
    );
  });
  const skull = new MeshBuilder();
  solid(skull, rings, PALETTE.skin);
  solid(skin, rings, PALETTE.skin);
  const geometry: BufferGeometry = skull.build();
  const face = new Mesh(geometry, new MeshBasicMaterial());

  const both = (mesh: MeshBuilder, outline: Outline, thickness: number, color: string) => {
    plate(mesh, face, outline, thickness, color);
    plate(mesh, face, mirrored(outline), thickness, color);
  };
  const female = gender === 'female';

  both(skin, ellipse(0.066, 1.028, 0.021, 0.032, 8), 0.006, PALETTE.eye);
  both(skin, ellipse(0.073, 1.04, 0.007, 0.009, 4), 0.01, PALETTE.cream);
  both(skin, ellipse(0.098, 0.967, 0.022, 0.016, 6), 0.007, PALETTE.skinRosy);
  if (female) {
    const lash: Outline = [
      [0.082, 1.044],
      [0.11, 1.06],
      [0.084, 1.06],
    ];
    both(skin, lash, 0.008, PALETTE.eye);
  }
  const smile: Outline = [
    [-0.036, 0.94],
    [-0.017, 0.921],
    [0.017, 0.921],
    [0.036, 0.94],
    [0, 0.933],
  ];
  plate(skin, face, smile, 0.005, PALETTE.mouth);
  blob(skin, new Vector3(0, 0.984, 0.168), female ? 0.022 : 0.029, PALETTE.skinRosy, {
    sides: 5,
  });
  for (const side of [1, -1]) {
    blob(skin, new Vector3(side * 0.176, 1.0, -0.005), 0.032, PALETTE.skin, { height: 0.042 });
  }

  const thick = female ? 0.013 : 0.023;
  const brow: Outline = [
    [0.036, 1.087],
    [0.075, 1.09],
    [0.108, 1.078],
    [0.104, 1.078 + thick],
    [0.074, 1.092 + thick],
    [0.036, 1.087 + thick],
  ];
  both(hair, brow, 0.012, browColor);
}
