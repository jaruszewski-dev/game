import { type BufferGeometry, Vector3 } from 'three';
import { PALETTE } from '../scene/palette';
import { BlockBuilder } from './block-builder';
import type { Ring } from './mesh-builder';
import { ring } from './mesh-builder';
import { createRandom, type Random } from './random';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);
const SIDES = [-1, 1] as const;

const CAB_HALF = 0.54;
const CAB_BEVEL = 0.035;
/** Przednia szyba leży na skosie kabiny: od dołu do góry, jako [z, y]. */
const WINDSHIELD = { bottom: [0.62, 0.86], top: [0.42, 1.27] } as const;
const BED_HALF = 0.55;
const AXLES = [0.9, -0.82] as const;
const WHEEL_RADIUS = 0.25;

/**
 * Zielony pickup przodem do +Z, z plonami na pace. Zajmuje pole 2 x 3 kafelki, koła stoją
 * na ziemi. `glass` to szyby i klosze reflektorów.
 */
export function createPickup(seed: number): { body: BufferGeometry; glass: BufferGeometry } {
  const random = createRandom(seed + 120);
  const body = new BlockBuilder();
  const glass = new BlockBuilder();

  body.box(v(-0.4, 0.26, -1.32), v(0.4, 0.38, 1.24), PALETTE.galosh);
  addBed(body);
  addCargo(body, random);
  addCab(body, glass);
  addFront(body, glass);
  for (const z of AXLES) for (const side of SIDES) addWheel(body, side, z);

  // Zderzaki nie są w równej odległości od środka kół, więc dosuwamy całość na środek pola.
  const [bodyGeometry, glassGeometry] = [body.build(), glass.build()].map((geometry) =>
    geometry.translate(0, 0, 0.035).scale(1.03, 1.03, 1.03),
  ) as [BufferGeometry, BufferGeometry];
  return { body: bodyGeometry, glass: glassGeometry };
}

/** Skrzynia ładunkowa z ciemniejszą listwą i śniegiem na burtach. */
function addBed(mesh: BlockBuilder): void {
  const [back, front] = [-1.36, -0.1];
  mesh.box(v(-0.52, 0.4, back), v(0.52, 0.5, front), PALETTE.plankDark, PALETTE.snowShade);
  for (const side of SIDES) {
    const wall = (inner: number, outer: number, y0: number, y1: number, color: string) =>
      mesh.box(
        v(Math.min(side * inner, side * outer), y0, back - 0.02),
        v(Math.max(side * inner, side * outer), y1, front),
        color,
      );
    wall(BED_HALF - 0.03, BED_HALF + 0.03, 0.42, 0.74, PALETTE.pickupGreen);
    wall(BED_HALF - 0.05, BED_HALF + 0.05, 0.74, 0.79, PALETTE.pickupGreenDark);
    wall(BED_HALF - 0.045, BED_HALF + 0.045, 0.79, 0.83, PALETTE.snow);
    // Tylne światła.
    mesh.box(
      v(side * 0.47 - 0.04, 0.53, back - 0.065),
      v(side * 0.47 + 0.04, 0.63, back - 0.04),
      PALETTE.trimRed,
    );
  }
  mesh.box(v(-0.52, 0.42, back - 0.04), v(0.52, 0.77, back + 0.02), PALETTE.pickupGreen);
  mesh.box(v(-0.51, 0.77, back - 0.045), v(0.51, 0.82, back + 0.025), PALETTE.snow);
  mesh.box(v(-0.52, 0.42, front - 0.06), v(0.52, 0.8, front), PALETTE.pickupGreen);
  mesh.box(v(-BED_HALF, 0.3, -1.48), v(BED_HALF, 0.39, -1.42), PALETTE.toolSteel);
}

/** Dwie skrzynki z warzywami i worek. */
function addCargo(mesh: BlockBuilder, random: Random): void {
  const crate = (x: number, z: number, top: number, crops: readonly [string, string]) => {
    mesh.box(v(x - 0.2, 0.5, z - 0.2), v(x + 0.2, top, z + 0.2), PALETTE.board, PALETTE.boardDark);
    for (let i = 0; i < 9; i++) {
      const center = {
        x: x + ((i % 3) - 1) * 0.12,
        z: z + (Math.floor(i / 3) - 1) * 0.12,
      };
      const turn = random.between(0, 6);
      const lump = (y: number, radius: number) => ring({ y, radius, sides: 5, center, turn });
      const [low, high] = [lump(top, 0.075), lump(top + 0.055, 0.055)];
      const color = crops[i % 2] ?? crops[0];
      mesh.band(low, high, color);
      mesh.tip(high, v(center.x, top + random.between(0.08, 0.1), center.z), color);
    }
  };
  crate(-0.22, -0.96, 0.74, [PALETTE.carrotRoot, PALETTE.potatoSkin]);
  crate(0.26, -0.42, 0.8, [PALETTE.potatoSkin, PALETTE.potatoSkinDark]);
  // Resztka śniegu na dalszej skrzynce.
  mesh.box(v(0.05, 0.8, -0.63), v(0.47, 0.85, -0.5), PALETTE.snow);

  const center = { x: -0.24, z: -0.46 };
  const sack: Ring[] = [
    [0.5, 0.17],
    [0.58, 0.22],
    [0.74, 0.21],
    [0.86, 0.11],
    [0.89, 0.05],
    [0.94, 0.08],
  ].map(([y = 0, radius = 0]) => ring({ y, radius, sides: 8, center }));
  for (const [i, lower] of sack.slice(0, -1).entries()) {
    mesh.band(lower, sack[i + 1] ?? lower, i === 3 ? PALETTE.leather : PALETTE.sack);
  }
  mesh.tip(sack.at(-1) ?? [], v(center.x, 0.92, center.z), PALETTE.sack);
}

/** Kabina ze skośną szybą, bocznymi oknami, klamkami i śniegiem na dachu. */
function addCab(body: BlockBuilder, glass: BlockBuilder): void {
  const { bottom, top } = WINDSHIELD;
  body.bevelled(
    [[-0.06, 0.4], [-0.06, 1.2], [0.02, 1.27], top, bottom, [0.62, 0.4]],
    CAB_HALF,
    CAB_BEVEL,
    PALETTE.pickupGreen,
  );
  body.bevelled(
    [
      [-0.07, 1.3],
      [-0.03, 1.4],
      [0.14, 1.43],
      [0.36, 1.41],
      [0.46, 1.3],
    ],
    0.52,
    0.03,
    PALETTE.snow,
  );

  // Szyba przednia: na skosie, tuż przed blachą.
  const length = Math.hypot(top[0] - bottom[0], top[1] - bottom[1]);
  const lean = v(0, (bottom[0] - top[0]) / length, (top[1] - bottom[1]) / length);
  const onSlope = (x: number, t: number) =>
    v(
      x,
      bottom[1] + (top[1] - bottom[1]) * t,
      bottom[0] + (top[0] - bottom[0]) * t,
    ).addScaledVector(lean, CAB_BEVEL + 0.012);
  glass.face(
    [onSlope(-0.44, 0.1), onSlope(0.44, 0.1), onSlope(0.44, 0.87), onSlope(-0.44, 0.87)],
    lean,
    PALETTE.pickupGlass,
  );
  const rear = -0.06 - CAB_BEVEL - 0.012;
  glass.face(
    [v(-0.35, 0.93, rear), v(0.35, 0.93, rear), v(0.35, 1.15, rear), v(-0.35, 1.15, rear)],
    v(0, 0, -1),
    PALETTE.pickupGlass,
  );

  for (const side of SIDES) {
    const x = side * (CAB_HALF + 0.01);
    glass.face(
      [v(x, 0.86, 0.04), v(x, 1.17, 0.04), v(x, 1.17, 0.38), v(x, 0.86, 0.52)],
      v(side, 0, 0),
      PALETTE.pickupGlass,
    );
    // Listwy i klamka wystają z boku na `out`.
    const strip = (z0: number, z1: number, y0: number, y1: number, out: number, color: string) =>
      body.box(
        v(side * CAB_HALF + Math.min(side * out, 0), y0, z0),
        v(side * CAB_HALF + Math.max(side * out, 0), y1, z1),
        color,
      );
    strip(0.2, 0.235, 0.86, 1.17, 0.02, PALETTE.pickupGreenDark);
    strip(0.1, 0.2, 0.72, 0.75, 0.035, PALETTE.toolEdge);
    strip(-0.02, 0.58, 0.6, 0.64, 0.015, PALETTE.cream);
    // Próg między kołami.
    body.box(
      v(side * BED_HALF - 0.07, 0.27, -0.44),
      v(side * BED_HALF + 0.07, 0.31, 0.56),
      PALETTE.galosh,
    );
  }
}

/** Maska pod śniegiem, atrapa chłodnicy, reflektory i zderzak. */
function addFront(body: BlockBuilder, glass: BlockBuilder): void {
  body.bevelled(
    [
      [0.6, 0.42],
      [0.6, 0.84],
      [1.16, 0.78],
      [1.25, 0.68],
      [1.25, 0.42],
    ],
    0.4,
    0.05,
    PALETTE.pickupGreen,
  );
  body.bevelled(
    [
      [0.7, 0.85],
      [0.76, 0.92],
      [1.04, 0.89],
      [1.13, 0.81],
    ],
    0.33,
    0.03,
    PALETTE.snow,
  );
  body.box(v(-0.24, 0.44, 1.27), v(0.24, 0.7, 1.33), PALETTE.cream);
  for (let i = 0; i < 4; i++) {
    const y = 0.47 + i * 0.06;
    body.box(v(-0.21, y, 1.32), v(0.21, y + 0.025, 1.345), PALETTE.galosh);
  }
  for (const side of SIDES) {
    const x = side * 0.43;
    const [steel, light] = [PALETTE.toolEdge, PALETTE.windowGlowPale];
    body.drum(v(x, 0.66, 1.12), v(0, 0, 0.16), [0.1, 0.115], 12, steel, [steel, steel]);
    glass.drum(v(x, 0.66, 1.28), v(0, 0, 0.02), [0.09, 0.09], 12, light, [null, light]);
  }
  body.box(v(-0.6, 0.3, 1.33), v(0.6, 0.4, 1.41), PALETTE.toolSteel);
}

/** Koło z kremową felgą i czerwonym kołpakiem, nad nim błotnik ze śniegiem. */
function addWheel(mesh: BlockBuilder, side: number, z: number): void {
  const axle = (x: number) => v(side * x, WHEEL_RADIUS, z);
  const { rubber, cream, trimRed } = PALETTE;
  mesh.drum(axle(0.435), v(side * 0.19, 0, 0), [0.25, 0.25], 14, rubber, [rubber, rubber]);
  mesh.drum(axle(0.6), v(side * 0.035, 0, 0), [0.13, 0.13], 10, cream, [null, cream]);
  mesh.drum(axle(0.6), v(side * 0.045, 0, 0), [0.05, 0.05], 8, trimRed, [null, trimRed]);

  const segments = 7;
  const [inner, outer] = [0.42, 0.66];
  const arc = (x: number, radius: number, step: number) => {
    const angle = (step / segments) * Math.PI;
    return v(side * x, 0.27 + radius * Math.sin(angle), z + radius * Math.cos(angle));
  };
  const [low, high] = [0.27, 0.36];
  const green = PALETTE.pickupGreenDark;
  for (let i = 0; i < segments; i++) {
    const strip = (radius: number) => [
      arc(inner, radius, i),
      arc(outer, radius, i),
      arc(outer, radius, i + 1),
      arc(inner, radius, i + 1),
    ];
    const outward = arc(0, 1, i + 0.5).sub(v(0, 0.27, z));
    mesh.face(strip(high), outward, green);
    mesh.face(strip(low), outward.clone().negate(), green);
    mesh.face(
      [arc(outer, low, i), arc(outer, high, i), arc(outer, high, i + 1), arc(outer, low, i + 1)],
      v(side, 0, 0),
      green,
    );
  }
  for (const end of [0, segments]) {
    mesh.face(
      [arc(inner, low, end), arc(inner, high, end), arc(outer, high, end), arc(outer, low, end)],
      v(0, -1, 0),
      green,
    );
  }
  const [x0, x1] = [side * 0.43, side * 0.65];
  mesh.box(
    v(Math.min(x0, x1), 0.6175, z - 0.17),
    v(Math.max(x0, x1), 0.6525, z + 0.17),
    PALETTE.snow,
  );
}
