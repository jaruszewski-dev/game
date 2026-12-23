import type { CropId } from '@osada/game-data';
import { type BufferGeometry, Vector3 } from 'three';
import { PALETTE } from '../scene/palette';
import { BED_ROWS, BED_SOIL_HEIGHT } from './bed';
import { MeshBuilder, polar, ring, TURN } from './mesh-builder';
import { createRandom, type Random } from './random';

/** Etapy wzrostu w kolejności. */
export const CROP_STAGES = ['sown', 'growing', 'ready'] as const;
export type CropStage = (typeof CROP_STAGES)[number];

type Spot = { x: number; z: number };
type Draw = (mesh: MeshBuilder, random: Random) => void;

const SOIL = BED_SOIL_HEIGHT;

/** Punkt względem miejsca, w którym roślina wychodzi z ziemi. */
const from = ({ x, z }: Spot, angle: number, radius: number, height: number) =>
  polar(angle, radius, SOIL + height).add(new Vector3(x, 0, z));

/** Miejsca wzdłuż zagonów; co drugi zagon jest przesunięty, żeby rośliny się nie zasłaniały. */
function spots(random: Random, perRow: number, jitter = 0.02): Spot[] {
  const step = 0.76 / perRow;
  return BED_ROWS.flatMap((z, row) =>
    Array.from({ length: perRow }, (_, i) => ({
      x:
        (i - (perRow - 1) / 2) * step +
        (row % 2 === 0 ? -1 : 1) * step * 0.18 +
        random.between(-jitter, jitter),
      z: z + random.between(-jitter, jitter),
    })),
  );
}

/** Bryła zwężona u dołu, bez spodu: owoc, bulwa albo kępa liści. */
function addLump(
  mesh: MeshBuilder,
  random: Random,
  center: Vector3,
  { radius, height, sides = 5 }: { radius: number; height: number; sides?: number },
  colors: { side: string; top: string },
  roughness = 0,
): void {
  const turn = random.between(0, TURN);
  const bumps = Array.from({ length: sides }, () => 1 - random.between(0, roughness));
  const at = (scale: number, y: number) =>
    ring({
      y: center.y + y * height,
      radius: (i) => radius * scale * (bumps[i] ?? 1),
      sides,
      center,
      turn,
    });
  const waist = at(1, 0.55);
  mesh.band(at(0.6, 0), waist, colors.side);
  mesh.tip(waist, center.clone().setY(center.y + height), colors.top);
}

/** Liść: wąski u nasady, najszerszy w połowie. */
function addLeaf(
  mesh: MeshBuilder,
  spot: Spot,
  { angle, reach, height, width }: { angle: number; reach: number; height: number; width: number },
  color: string,
): void {
  mesh.tube(
    [
      from(spot, angle, 0.01, -0.03),
      from(spot, angle, reach * 0.5, height * 0.75),
      from(spot, angle, reach, height),
    ],
    [width * 0.35, width],
    color,
    { sides: 3 },
  );
}

/** Kiełek z dwóch listków. */
function addSprout(mesh: MeshBuilder, random: Random, spot: Spot, size: number): void {
  const angle = random.between(0, TURN);
  for (const side of [0, TURN / 2]) {
    mesh.tube(
      [from(spot, angle + side, 0, -0.02), from(spot, angle + side, size * 0.6, size)],
      [size * 0.28],
      PALETTE.sprout,
      { sides: 3 },
    );
  }
}

/** Tabliczka ogrodnika w kolorze plonu, żeby było wiadomo, co rośnie w ziemi. */
function addMarker(mesh: MeshBuilder, color: string): void {
  const spot = { x: 0.31, z: -0.3 };
  const top = SOIL + 0.24;
  mesh.tube(
    [new Vector3(spot.x, SOIL - 0.04, spot.z), new Vector3(spot.x, top + 0.02, spot.z)],
    [0.03],
    PALETTE.plankDark,
  );
  const board = (y: number) =>
    [
      [0.085, 0.03],
      [-0.085, 0.03],
      [-0.085, -0.03],
      [0.085, -0.03],
    ].map(([x = 0, z = 0]) => new Vector3(spot.x + x, y, spot.z + z));
  mesh.underside(board(top - 0.12), new Vector3(spot.x, top - 0.12, spot.z), PALETTE.plankDark);
  mesh.band(board(top - 0.12), board(top), color);
  mesh.tip(board(top), new Vector3(spot.x, top + 0.04, spot.z), PALETTE.snow);
}

const grainSown: Draw = (mesh, random) => {
  addMarker(mesh, PALETTE.grainEar);
  // Gęsty siew: ziarna leżą rzędami na zagonach.
  for (const spot of spots(random, 6, 0.025)) {
    const size = random.between(0.02, 0.028);
    addLump(
      mesh,
      random,
      new Vector3(spot.x, SOIL - 0.012, spot.z),
      { radius: size, height: size * 1.8, sides: 3 },
      { side: PALETTE.grainEarDark, top: PALETTE.grainEar },
    );
  }
};

const grainGrowing: Draw = (mesh, random) => {
  for (const spot of spots(random, 5)) {
    const turn = random.between(0, TURN);
    for (let i = 0; i < 3; i++) {
      const height = random.between(0.24, 0.36);
      mesh.tube(
        [
          from(spot, 0, 0, -0.03),
          from(spot, turn + (i / 3) * TURN, random.between(0.04, 0.09), height),
        ],
        [0.028],
        i === 0 ? PALETTE.leaf : PALETTE.sprout,
        { sides: 3 },
      );
    }
  }
};

const grainReady: Draw = (mesh, random) => {
  // Wysoki, równy łan z ciężkimi kłosami pochylonymi w jedną stronę.
  const wind = random.between(-0.5, 0.5);
  spots(random, 6).forEach((spot, i) => {
    const height = random.between(0.42, 0.54);
    const angle = wind + random.between(-0.5, 0.5);
    const neck = from(spot, angle, 0.02, height);
    mesh.tube([from(spot, 0, 0, -0.03), neck], [0.024], PALETTE.grainStalk, { sides: 3 });
    mesh.tube(
      [
        from(spot, angle, 0.01, height - 0.14),
        from(spot, angle, 0.035, height + 0.06),
        from(spot, angle, 0.09, height + 0.25),
      ],
      [0.03, 0.054],
      i % 2 === 0 ? PALETTE.grainEar : PALETTE.grainEarDark,
    );
  });
};

const potatoLeaves = { side: PALETTE.leafDark, top: PALETTE.leaf };

const potatoSown: Draw = (mesh, random) => {
  addMarker(mesh, PALETTE.potatoSkin);
  // Sadzeniaki w osobnych kopczykach.
  for (const spot of spots(random, 3)) {
    addLump(
      mesh,
      random,
      new Vector3(spot.x, SOIL - 0.03, spot.z),
      { radius: 0.085, height: 0.075 },
      { side: PALETTE.soilDark, top: PALETTE.soil },
      0.15,
    );
    addLump(
      mesh,
      random,
      new Vector3(spot.x, SOIL + 0.02, spot.z),
      { radius: 0.035, height: 0.05, sides: 4 },
      { side: PALETTE.potatoSkinDark, top: PALETTE.potatoSkin },
    );
  }
};

const potatoGrowing: Draw = (mesh, random) => {
  for (const spot of spots(random, 2, 0.03)) {
    const turn = random.between(0, TURN);
    addLump(
      mesh,
      random,
      new Vector3(spot.x, SOIL - 0.02, spot.z),
      { radius: 0.1, height: 0.17 },
      potatoLeaves,
      0.2,
    );
    for (let i = 0; i < 3; i++) {
      const angle = turn + (i / 3) * TURN;
      addLeaf(mesh, spot, { angle, reach: 0.15, height: 0.1, width: 0.045 }, PALETTE.leaf);
    }
  }
};

const potatoReady: Draw = (mesh, random) => {
  // Niskie krzaki pośrodku, a z zewnętrznych zagonów wystają duże bulwy.
  for (const x of [-0.24, 0.02, 0.27]) {
    const center = new Vector3(x + random.between(-0.02, 0.02), SOIL - 0.02, 0);
    const height = random.between(0.2, 0.26);
    addLump(mesh, random, center, { radius: 0.15, height, sides: 6 }, potatoLeaves, 0.25);
    addLump(
      mesh,
      random,
      center.clone().setY(SOIL + height * 0.8),
      { radius: 0.035, height: 0.05, sides: 4 },
      { side: PALETTE.potatoFlower, top: PALETTE.potatoFlower },
    );
  }
  for (const z of [-0.27, 0.27]) {
    for (const x of [-0.27, -0.03, 0.23]) {
      const spot = { x: x + random.between(-0.03, 0.03), z: z + random.between(-0.02, 0.02) };
      addLump(
        mesh,
        random,
        new Vector3(spot.x, SOIL - 0.03, spot.z),
        { radius: random.between(0.115, 0.135), height: random.between(0.17, 0.2), sides: 6 },
        { side: PALETTE.potatoSkinDark, top: PALETTE.potatoSkin },
        0.2,
      );
    }
  }
};

const carrotSown: Draw = (mesh, random) => {
  addMarker(mesh, PALETTE.carrotRoot);
  for (const spot of spots(random, 4)) addSprout(mesh, random, spot, 0.07);
};

const carrotGrowing: Draw = (mesh, random) => {
  for (const spot of spots(random, 3)) {
    const turn = random.between(0, TURN);
    for (let i = 0; i < 3; i++) {
      const angle = turn + (i / 3) * TURN;
      addLeaf(
        mesh,
        spot,
        { angle, reach: 0.08, height: random.between(0.16, 0.22), width: 0.03 },
        i === 0 ? PALETTE.leaf : PALETTE.sprout,
      );
    }
  }
};

const carrotReady: Draw = (mesh, random) => {
  // Korzenie wychodzą z ziemi szerokimi ramionami, nad nimi wachlarz naci.
  for (const spot of spots(random, 2, 0.03)) {
    const turn = random.between(0, TURN);
    const crown = SOIL + random.between(0.12, 0.15);
    const at = (radius: number, y: number) => ring({ y, radius, sides: 5, center: spot, turn });
    const shoulder = at(0.095, crown);
    mesh.band(at(0.07, SOIL - 0.03), shoulder, PALETTE.carrotRoot);
    mesh.tip(shoulder, new Vector3(spot.x, crown + 0.04, spot.z), PALETTE.carrotRootLight);

    for (let i = 0; i < 5; i++) {
      const angle = turn + (i / 5) * TURN * 2;
      const wide = i < 3;
      const reach = wide ? 0.13 : 0.05;
      const height = wide ? random.between(0.3, 0.38) : random.between(0.4, 0.46);
      const base = new Vector3(spot.x, crown, spot.z);
      const tip = from(spot, angle, reach, height);
      if (wide) {
        const bend = from(spot, angle, reach * 0.55, height * 0.8);
        mesh.tube([base, bend, tip], [0.015, 0.038], PALETTE.leaf, { sides: 3 });
      } else {
        mesh.tube([base, tip], [0.03], PALETTE.sprout, { sides: 3 });
      }
    }
  }
};

const TOMATO_SPOTS: readonly Spot[] = [
  { x: -0.24, z: -0.2 },
  { x: 0.25, z: -0.12 },
  { x: -0.04, z: 0.22 },
];

function addStake(mesh: MeshBuilder, spot: Spot, height: number): void {
  mesh.tube([from(spot, 0, 0, -0.04), from(spot, 0, 0, height)], [0.034], PALETTE.plank);
}

const tomatoSown: Draw = (mesh, random) => {
  addMarker(mesh, PALETTE.tomatoFruit);
  for (const spot of TOMATO_SPOTS) {
    addStake(mesh, spot, 0.3);
    addSprout(mesh, random, { x: spot.x + 0.06, z: spot.z + 0.04 }, 0.09);
  }
};

const tomatoGrowing: Draw = (mesh, random) => {
  for (const spot of TOMATO_SPOTS) {
    addStake(mesh, spot, 0.62);
    addLump(
      mesh,
      random,
      new Vector3(spot.x, SOIL, spot.z),
      { radius: 0.13, height: random.between(0.26, 0.32), sides: 6 },
      potatoLeaves,
      0.25,
    );
    addSprout(mesh, random, { x: spot.x, z: spot.z }, 0.36);
  }
};

const tomatoReady: Draw = (mesh, random) => {
  // Wysokie krzaki przy palikach, obwieszone dużymi owocami.
  for (const spot of TOMATO_SPOTS) {
    addStake(mesh, spot, 0.9);
    const turn = random.between(0, TURN);
    const height = random.between(0.56, 0.64);
    const bumps = Array.from({ length: 6 }, (_, i) =>
      i % 2 === 0 ? random.between(0.95, 1.05) : random.between(0.68, 0.78),
    );
    // Postrzępione brzegi, żeby krzak wyglądał na liściasty.
    const at = (radius: number, y: number, droop = 0) =>
      ring({
        y: SOIL + y * height,
        radius: (i) => radius * (bumps[i] ?? 1),
        sides: 6,
        center: spot,
        turn,
        lift: (i) => (i % 2 === 0 ? -droop : droop),
      });
    const waist = at(0.19, 0.4, 0.06);
    const shoulder = at(0.15, 0.78, 0.05);
    mesh.band(at(0.09, 0), waist, PALETTE.leafDark);
    mesh.band(waist, shoulder, PALETTE.leaf);
    mesh.tip(shoulder, from(spot, 0, 0, height), PALETTE.sprout);
    // Owoce wspinają się spiralą, więc kilka widać z każdej strony.
    for (let i = 0; i < 4; i++) {
      const center = from(spot, turn + i * (TURN / 4 + 0.35), 0.13, 0.03 + i * 0.12);
      addLump(
        mesh,
        random,
        center,
        { radius: 0.09, height: 0.15 },
        { side: PALETTE.tomatoFruit, top: PALETTE.tomatoFruitLight },
      );
    }
  }
};

const shape =
  (draw: Draw) =>
  (seed: number): BufferGeometry => {
    const mesh = new MeshBuilder();
    draw(mesh, createRandom(seed));
    return mesh.build();
  };

export const CROP_SHAPES: Readonly<
  Record<CropId, Readonly<Record<CropStage, (seed: number) => BufferGeometry>>>
> = {
  grain: { sown: shape(grainSown), growing: shape(grainGrowing), ready: shape(grainReady) },
  potato: { sown: shape(potatoSown), growing: shape(potatoGrowing), ready: shape(potatoReady) },
  carrot: { sown: shape(carrotSown), growing: shape(carrotGrowing), ready: shape(carrotReady) },
  tomato: { sown: shape(tomatoSown), growing: shape(tomatoGrowing), ready: shape(tomatoReady) },
};
