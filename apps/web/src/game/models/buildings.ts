import { type BufferGeometry, Vector3 } from 'three';
import { PALETTE } from '../scene/palette';
import { MeshBuilder, ring } from './mesh-builder';
import { createRandom, type Random } from './random';

const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Bryły o prostych ścianach: podajemy kształt, a stronę ścianki wybiera kierunek na zewnątrz. */
class BlockBuilder extends MeshBuilder {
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
}

type RoofShape = {
  /** Połowa rozpiętości wraz z okapem. */
  half: number;
  eave: number;
  ridge: number;
  back: number;
  front: number;
  snow: number;
};

/** Dach dwuspadowy z kalenicą wzdłuż osi Z, deskami pod spodem i grubą czapą śniegu. */
function addRoof(mesh: BlockBuilder, random: Random, shape: RoofShape, trim: string): void {
  const { half, eave, ridge, back, front, snow } = shape;
  const board = 0.05;
  const along = v(0, 0, front - back);
  for (const side of [-1, 1]) {
    mesh.prism(
      [
        v(0, ridge, back),
        v(side * half, eave, back),
        v(side * half, eave + board, back),
        v(0, ridge + board, back),
      ],
      along,
      PALETTE.boardDark,
      PALETTE.board,
    );
    // Malowana wiatrownica na szczycie; końce krzyżują się nad kalenicą.
    const slope = v(-side * half, ridge - eave, 0);
    const lower = v(side * (half + 0.02), eave - 0.07, front);
    const upper = lower.clone().addScaledVector(slope, 1.13);
    mesh.prism(
      [lower, upper, upper.clone().add(v(0, 0.12, 0)), lower.clone().add(v(0, 0.12, 0))],
      v(0, 0, 0.045),
      trim,
      trim,
    );
  }

  // Śnieg: przekroje wzdłuż kalenicy, każdy trochę inny, żeby brzeg był miękki i nierówny.
  const stations = 6;
  const rings = Array.from({ length: stations }, (_, station) => {
    const t = station / (stations - 1);
    const isEnd = station === 0 || station === stations - 1;
    const z = back - 0.03 + (front - back + 0.05) * t;
    const thick = snow * (isEnd ? 0.72 : random.between(0.9, 1.12));
    const slopeY = (x: number) => ridge + board + ((eave - ridge) * Math.abs(x)) / half;
    const edge = (side: number) => {
      const reach = half + random.between(0.02, 0.07);
      const sag = random.between(0.03, 0.09);
      return {
        under: v(side * (reach - 0.05), slopeY(reach) - sag * 0.4, z),
        lip: v(side * (reach + 0.05), slopeY(reach) + thick * 0.3 - sag, z),
        top: v(side * (reach - 0.07), slopeY(reach - 0.07) + thick * 0.95, z),
      };
    };
    const left = edge(-1);
    const right = edge(1);
    const mid = (side: number) =>
      v(side * half * 0.5, slopeY(half * 0.5) + thick * random.between(1.08, 1.25), z);
    return [
      v(0, ridge + board - 0.02, z),
      left.under,
      left.lip,
      left.top,
      mid(-1),
      v(0, ridge + board + thick * 1.05, z),
      mid(1),
      right.top,
      right.lip,
      right.under,
    ];
  });
  const core = (y: number) => v(0, y, 0);
  for (let station = 0; station < stations - 1; station++) {
    const a = rings[station] ?? [];
    const b = rings[station + 1] ?? [];
    a.forEach((point, i) => {
      const next = (i + 1) % a.length;
      const corners = [point, a[next] ?? point, b[next] ?? point, b[i] ?? point] as const;
      // Dolne ścianki patrzą w deski, pozostałe od środka dachu.
      const under = i === 0 || i === a.length - 1;
      const outward = under
        ? v(0, -1, 0)
        : v(corners[0].x + corners[1].x, 0, 0).add(core(0.4 + (i > 2 && i < 7 ? 1 : 0)));
      const color = i === 1 || i === 8 ? PALETTE.snowShade : PALETTE.snow;
      mesh.face([corners[0], corners[1], corners[2]], outward, color);
      mesh.face([corners[0], corners[2], corners[3]], outward, color);
    });
  }
  for (const [end, direction] of [
    [rings[0], -1],
    [rings.at(-1), 1],
  ] as const) {
    if (!end) continue;
    const outward = v(0, 0, direction);
    const [bottom, lu, ll, lt, lm, top, rm, rt, rl, ru] = end;
    if (!bottom || !lu || !ll || !lt || !lm || !top || !rm || !rt || !rl || !ru) continue;
    mesh.face([bottom, lu, ll, lt, lm], outward, PALETTE.snowShade);
    mesh.face([bottom, lm, top], outward, PALETTE.snowShade);
    mesh.face([bottom, top, rm], outward, PALETTE.snowShade);
    mesh.face([bottom, rm, rt, rl, ru], outward, PALETTE.snowShade);
  }
}

type Wall = {
  /** Punkt ściany na poziomie ziemi, w osi okna. */
  origin: Vector3;
  /** W prawo wzdłuż ściany i na zewnątrz. */
  right: Vector3;
  out: Vector3;
};

/** Prostokątna deska na ścianie: od (u0, y0) do (u1, y1), wystająca od `d0` do `d1`. */
function addPlate(
  mesh: BlockBuilder,
  { origin, right, out }: Wall,
  [u0, y0, u1, y1]: readonly [number, number, number, number],
  [d0, d1]: readonly [number, number],
  color: string,
): void {
  const at = (u: number, y: number) =>
    origin.clone().addScaledVector(right, u).addScaledVector(out, d0).setY(y);
  mesh.prism(
    [at(u0, y0), at(u1, y0), at(u1, y1), at(u0, y1)],
    out.clone().multiplyScalar(d1 - d0),
    color,
    color,
  );
}

type Trim = { frame: string; accent: string };

/** Okno z rzeźbioną koroną, okiennicami i śniegiem na parapecie. Szyba trafia do `glass`. */
function addWindow(
  mesh: BlockBuilder,
  glass: BlockBuilder,
  wall: Wall,
  sill: number,
  trim: Trim,
  { width = 0.3, height = 0.4, shutters = true } = {},
): void {
  const half = width / 2;
  const top = sill + height;
  const at = (u: number, y: number, d: number) =>
    wall.origin.clone().addScaledVector(wall.right, u).addScaledVector(wall.out, d).setY(y);

  // Szyba jaśniejsza u dołu, jakby na parapecie stała lampa.
  const middle = sill + height * 0.5;
  glass.face(
    [at(-half, sill, 0.05), at(half, sill, 0.05), at(half, middle, 0.05), at(-half, middle, 0.05)],
    wall.out,
    PALETTE.windowGlowPale,
  );
  glass.face(
    [at(-half, middle, 0.05), at(half, middle, 0.05), at(half, top, 0.05), at(-half, top, 0.05)],
    wall.out,
    PALETTE.windowGlow,
  );

  const rim = 0.05;
  const depth = [0, 0.09] as const;
  addPlate(mesh, wall, [-half - rim, sill, -half, top], depth, trim.frame);
  addPlate(mesh, wall, [half, sill, half + rim, top], depth, trim.frame);
  addPlate(mesh, wall, [-half - rim, top, half + rim, top + rim], depth, trim.frame);
  addPlate(mesh, wall, [-half - 0.08, sill - rim, half + 0.08, sill], [0, 0.13], trim.frame);
  addPlate(mesh, wall, [-0.012, sill, 0.012, top], [0.05, 0.07], trim.frame);
  addPlate(mesh, wall, [-half, middle + 0.05, half, middle + 0.075], [0.05, 0.07], trim.frame);

  // Korona nad oknem i śnieg na niej.
  const crown = top + rim;
  mesh.prism(
    [at(-half - 0.1, crown, 0), at(half + 0.1, crown, 0), at(0, crown + 0.15, 0)],
    wall.out.clone().multiplyScalar(0.1),
    trim.accent,
    trim.accent,
  );
  for (const side of [-1, 1]) {
    mesh.prism(
      [
        at(side * (half + 0.12), crown, 0),
        at(0, crown + 0.15, 0),
        at(0, crown + 0.2, 0),
        at(side * (half + 0.1), crown + 0.045, 0),
      ],
      wall.out.clone().multiplyScalar(0.12),
      PALETTE.snow,
      PALETTE.snow,
    );
    if (shutters) {
      const [near, far] = [half + rim + 0.01, half + rim + 0.14];
      const span = side < 0 ? ([-far, -near] as const) : ([near, far] as const);
      addPlate(mesh, wall, [span[0], sill, span[1], top], [0, 0.05], trim.accent);
      addPlate(
        mesh,
        wall,
        [span[0] + 0.03, middle - 0.03, span[1] - 0.03, middle + 0.03],
        [0.05, 0.065],
        trim.frame,
      );
    }
  }
  addPlate(mesh, wall, [-half - 0.06, sill, half + 0.06, sill + 0.035], [0.05, 0.12], PALETTE.snow);
}

const CABIN_TRIMS: readonly Trim[] = [
  { frame: PALETTE.trimWhite, accent: PALETTE.trimBlue },
  { frame: PALETTE.trimWhite, accent: PALETTE.trimRed },
  { frame: PALETTE.trimWhite, accent: PALETTE.trimGreen },
];

/** Wylot komina chaty względem jej środka: tu zaczyna się dym. */
export const CABIN_CHIMNEY = { x: -0.42, y: 2.72, z: -0.35 } as const;

/**
 * Chata z bali szczytem do przodu: na szczycie okna, z prawego boku ganek z drzwiami.
 * Podstawa ok. 2,9 x 2,9, wysokość ok. 2,8.
 */
export function createCabin(seed: number): { body: BufferGeometry; glass: BufferGeometry } {
  const random = createRandom(seed + 40);
  const mesh = new BlockBuilder();
  const glass = new BlockBuilder();
  const trim = CABIN_TRIMS[seed % CABIN_TRIMS.length] ?? {
    frame: PALETTE.trimWhite,
    accent: PALETTE.trimBlue,
  };

  const halfX = 1;
  const halfZ = 1.15;
  const courses = 6;
  const radius = 0.115;
  const step = radius * 1.75;
  const base = 0.14;
  const wallTop = base + courses * step + 0.08;
  const over = 0.17;

  // Podmurówka, wnętrze zasłaniające szpary i bale układane na zrąb.
  mesh.box(
    v(-halfX - 0.05, -0.1, -halfZ - 0.05),
    v(halfX + 0.05, base, halfZ + 0.05),
    PALETTE.rock,
  );
  mesh.box(v(-halfX, 0, -halfZ), v(halfX, wallTop, halfZ), PALETTE.logDark);
  for (let course = 0; course < courses; course++) {
    const tone = () => (random.between(0, 1) < 0.35 ? PALETTE.logDark : PALETTE.log);
    const y = base + radius + course * step;
    for (const side of [-1, 1]) {
      mesh.log(
        v(-halfX - over, y, side * halfZ),
        v(2 * (halfX + over), 0, 0),
        radius,
        tone(),
        PALETTE.logEnd,
      );
      mesh.log(
        v(side * halfX, y + step / 2, -halfZ - over),
        v(0, 0, 2 * (halfZ + over)),
        radius,
        tone(),
        PALETTE.logEnd,
      );
    }
  }

  // Szczyty z pionowych desek.
  const ridge = wallTop + 1.02;
  const planks = 8;
  for (const side of [-1, 1]) {
    const z = side * (halfZ + 0.04);
    for (let i = 0; i < planks; i++) {
      const x0 = -halfX - 0.06 + ((2 * halfX + 0.12) * i) / planks;
      const x1 = -halfX - 0.06 + ((2 * halfX + 0.12) * (i + 1)) / planks;
      const topAt = (x: number) => ridge - ((ridge - wallTop) * Math.abs(x)) / (halfX + 0.06);
      mesh.face(
        [
          v(x0, wallTop - 0.06, z),
          v(x1, wallTop - 0.06, z),
          v(x1, topAt(x1), z),
          v(x0, topAt(x0), z),
        ],
        v(0, 0, side),
        i % 2 === 0 ? PALETTE.board : PALETTE.boardDark,
      );
    }
    mesh.box(
      v(-halfX - 0.1, wallTop - 0.1, z - 0.03),
      v(halfX + 0.1, wallTop - 0.03, z + 0.03),
      trim.accent,
    );
  }

  const half = 1.34;
  const eave = ridge - ((ridge - wallTop) * half) / (halfX + 0.06);
  addRoof(
    mesh,
    random,
    { half, eave, ridge, back: -halfZ - 0.26, front: halfZ + 0.3, snow: 0.2 },
    trim.accent,
  );

  // Komin z gzymsem i czapą śniegu dookoła wylotu.
  const { x, y, z } = CABIN_CHIMNEY;
  mesh.box(v(x - 0.15, wallTop, z - 0.15), v(x + 0.15, y - 0.14, z + 0.15), PALETTE.brick);
  mesh.box(v(x - 0.19, y - 0.14, z - 0.19), v(x + 0.19, y - 0.05, z + 0.19), PALETTE.brickDark);
  mesh.box(v(x - 0.19, y - 0.05, z - 0.19), v(x + 0.19, y + 0.01, z + 0.19), PALETTE.snow);
  mesh.box(v(x - 0.1, y - 0.04, z - 0.1), v(x + 0.1, y + 0.02, z + 0.1), PALETTE.brickDark);

  const front = (u: number): Wall => ({
    origin: v(u, 0, halfZ + radius * 0.7),
    right: v(1, 0, 0),
    out: v(0, 0, 1),
  });
  addWindow(mesh, glass, front(-0.47), 0.58, trim);
  addWindow(mesh, glass, front(0.47), 0.58, trim);
  addWindow(mesh, glass, { ...front(0), origin: v(0, 0, halfZ + 0.03) }, wallTop + 0.22, trim, {
    width: 0.2,
    height: 0.24,
    shutters: false,
  });
  for (const side of [-1, 1]) {
    addWindow(
      mesh,
      glass,
      {
        origin: v(side * (halfX + radius * 0.7), 0, side > 0 ? 0.68 : 0.3),
        right: v(0, 0, -side),
        out: v(side, 0, 0),
      },
      0.58,
      trim,
    );
  }

  addPorch(mesh, glass, random, halfX, trim);

  // Zaspy przy ścianach zakrywają styk z ziemią.
  const drifts: [number, number, number, number][] = [
    [-halfX - 0.42, -halfZ - 0.3, -halfX + 0.1, halfZ + 0.32],
    [-halfX - 0.2, halfZ - 0.05, halfX + 0.3, halfZ + 0.42],
    [-halfX - 0.2, -halfZ - 0.4, halfX + 0.3, -halfZ + 0.05],
  ];
  for (const [x0, z0, x1, z1] of drifts) {
    mesh.snowPad(v(x0, -0.05, z0), v(x1, -0.05, z1), random.between(0.32, 0.4), random);
  }
  return { body: mesh.build(), glass: glass.build() };
}

/** Ganek na prawej ścianie: schodek, drzwi z okienkiem, dwa słupki i daszek pod śniegiem. */
function addPorch(
  mesh: BlockBuilder,
  glass: BlockBuilder,
  random: Random,
  wallX: number,
  trim: Trim,
): void {
  const z = -0.35;
  const wall: Wall = { origin: v(wallX + 0.08, 0, z), right: v(0, 0, -1), out: v(1, 0, 0) };
  mesh.box(
    v(wallX, -0.1, z - 0.42),
    v(wallX + 0.62, 0.17, z + 0.42),
    PALETTE.boardDark,
    PALETTE.board,
  );
  mesh.box(
    v(wallX + 0.6, -0.1, z - 0.3),
    v(wallX + 0.84, 0.08, z + 0.3),
    PALETTE.boardDark,
    PALETTE.snow,
  );
  addPlate(mesh, wall, [-0.27, 0.17, 0.27, 1.08], [0, 0.07], trim.frame);
  addPlate(mesh, wall, [-0.21, 0.17, 0.21, 1.02], [0.07, 0.09], trim.accent);
  addPlate(mesh, wall, [0.12, 0.52, 0.16, 0.6], [0.09, 0.13], PALETTE.brass);
  const pane = (u: number, y: number) =>
    wall.origin
      .clone()
      .addScaledVector(wall.right, u)
      .setY(y)
      .add(v(0.1, 0, 0));
  glass.face(
    [pane(-0.11, 0.72), pane(0.11, 0.72), pane(0.11, 0.92), pane(-0.11, 0.92)],
    wall.out,
    PALETTE.windowGlow,
  );

  for (const side of [-1, 1]) {
    const postZ = z + side * 0.36;
    mesh.box(
      v(wallX + 0.5, 0.17, postZ - 0.035),
      v(wallX + 0.57, 1.14, postZ + 0.035),
      PALETTE.boardDark,
    );
  }
  const slab = (inner: number, outer: number, thickness: number, reach: number) => [
    v(wallX, inner, z - 0.5),
    v(wallX + reach, outer, z - 0.5),
    v(wallX + reach, outer + thickness, z - 0.5),
    v(wallX, inner + thickness, z - 0.5),
  ];
  mesh.prism(slab(1.36, 1.12, 0.05, 0.7), v(0, 0, 1), PALETTE.boardDark, trim.accent);
  mesh.prism(
    slab(1.41, 1.17, random.between(0.12, 0.15), 0.74),
    v(0, 0, 1),
    PALETTE.snow,
    PALETTE.snowShade,
  );
}

/** Przęsło płotu wzdłuż osi X, długie na 1, więc kolejne łączą się w ciąg. */
export function createFence(seed: number): BufferGeometry {
  const random = createRandom(seed + 60);
  const mesh = new BlockBuilder();
  for (const y of [0.24, 0.46]) {
    mesh.box(v(-0.5, y, -0.045), v(0.5, y + 0.05, -0.01), PALETTE.boardDark, PALETTE.snow);
  }
  const pickets = 5;
  for (let i = 0; i < pickets; i++) {
    const x = -0.4 + (i / pickets) * 1 + random.between(-0.015, 0.015);
    const top = random.between(0.54, 0.66);
    const lean = random.between(-0.03, 0.03);
    const width = 0.055;
    const color = i % 2 === 0 ? PALETTE.board : PALETTE.boardDark;
    mesh.prism(
      [
        v(x - width, -0.05, -0.01),
        v(x + width, -0.05, -0.01),
        v(x + width + lean, top, -0.01),
        v(x + lean, top + 0.08, -0.01),
        v(x - width + lean, top, -0.01),
      ],
      v(0, 0, 0.04),
      color,
      color,
    );
    const cap = ring({ y: top + 0.03, radius: 0.075, sides: 5, center: { x: x + lean, z: 0.01 } });
    mesh.tip(cap, v(x + lean, top + 0.14, 0.01), PALETTE.snow);
    mesh.underside(cap, v(x + lean, top, 0.01), PALETTE.snowShade);
  }
  return mesh.build();
}

/** Drewno na opał: trzy warstwy szczap czołem do przodu, dwa kołki i śnieg na wierzchu. */
export function createWoodpile(seed: number): BufferGeometry {
  const random = createRandom(seed + 80);
  const mesh = new BlockBuilder();
  const radius = 0.09;
  for (let layer = 0; layer < 3; layer++) {
    const count = layer % 2 === 0 ? 5 : 4;
    for (let i = 0; i < count; i++) {
      const x = (i - (count - 1) / 2) * radius * 2;
      const z = -0.2 + random.between(-0.04, 0.04);
      mesh.log(
        v(x, radius * 0.9 + layer * radius * 1.65, z),
        v(0, 0, 0.4),
        radius * random.between(0.9, 1),
        random.between(0, 1) < 0.5 ? PALETTE.log : PALETTE.logDark,
        PALETTE.logEnd,
      );
    }
  }
  for (const side of [-1, 1]) {
    mesh.box(
      v(side * 0.47 - 0.03, -0.05, -0.03),
      v(side * 0.47 + 0.03, 0.66, 0.03),
      PALETTE.boardDark,
    );
  }
  mesh.snowPad(v(-0.44, 0.47, -0.23), v(0.44, 0.47, 0.23), 0.17, random);
  return mesh.build();
}

/** Studnia z cembrowiną z bali, kołowrotem i daszkiem. */
export function createWell(seed: number): BufferGeometry {
  const random = createRandom(seed + 100);
  const mesh = new BlockBuilder();
  const reach = 0.3;
  mesh.box(v(-reach, -0.05, -reach), v(reach, 0.42, reach), PALETTE.logDark, PALETTE.eye);
  for (let course = 0; course < 3; course++) {
    const y = 0.07 + course * 0.14;
    for (const side of [-1, 1]) {
      mesh.log(
        v(-reach - 0.1, y, side * reach),
        v(2 * reach + 0.2, 0, 0),
        0.08,
        PALETTE.log,
        PALETTE.logEnd,
      );
      mesh.log(
        v(side * reach, y + 0.07, -reach - 0.1),
        v(0, 0, 2 * reach + 0.2),
        0.08,
        PALETTE.logDark,
        PALETTE.logEnd,
      );
    }
  }
  for (const side of [-1, 1]) {
    mesh.box(
      v(side * 0.33 - 0.035, 0, -0.035),
      v(side * 0.33 + 0.035, 1.12, 0.035),
      PALETTE.boardDark,
    );
  }
  mesh.log(v(-0.36, 0.82, 0), v(0.72, 0, 0), 0.055, PALETTE.board, PALETTE.logEnd);
  mesh.box(v(-0.015, 0.6, -0.015), v(0.015, 0.8, 0.015), PALETTE.dryGrassDark);
  mesh.box(v(-0.075, 0.44, -0.075), v(0.075, 0.61, 0.075), PALETTE.toolSteel, PALETTE.snow);
  addRoof(
    mesh,
    random,
    { half: 0.52, eave: 1.02, ridge: 1.4, back: -0.42, front: 0.42, snow: 0.11 },
    PALETTE.trimBlue,
  );
  return mesh.build();
}
