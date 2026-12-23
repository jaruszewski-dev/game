import { type BufferGeometry, Vector3 } from 'three';
import { PALETTE } from '../scene/palette';
import { MeshBuilder, ring } from './mesh-builder';
import { createRandom, type Random } from './random';

const TURN = Math.PI * 2;

const polar = (angle: number, radius: number, y: number) =>
  new Vector3(radius * Math.cos(angle), y, radius * Math.sin(angle));

/**
 * Kopczyk śniegu pod rośliną. Zaczyna się pod ziemią i wystaje ponad `MAX_GROUND_RELIEF`,
 * więc model stojący na wysokości 0 nigdzie nie wisi ani nie tonie.
 */
function addMound(mesh: MeshBuilder, random: Random, radius: number, height: number): void {
  const sides = 7;
  const turn = random.between(0, TURN);
  const wobble = Array.from({ length: sides }, () => random.between(0.86, 1));
  const at = (scale: number, y: number) =>
    ring({ y, radius: (i) => radius * scale * (wobble[i] ?? 1), sides, turn });
  const foot = at(1, -0.05);
  const shoulder = at(0.72, height * 0.7);
  mesh.band(foot, shoulder, PALETTE.snow);
  mesh.tip(shoulder, new Vector3(0, height, 0), PALETTE.snow);
}

export function createTallGrass(seed: number): BufferGeometry {
  const random = createRandom(seed);
  const mesh = new MeshBuilder();
  addMound(mesh, random, 0.36, 0.2);

  const blades = 18;
  for (let i = 0; i < blades; i++) {
    const angle = (i / blades) * TURN * 2 + random.between(-0.3, 0.3);
    const outer = i >= blades / 2;
    const root = random.between(0.02, 0.1) + (outer ? 0.08 : 0);
    const reach = outer ? random.between(0.3, 0.42) : random.between(0.1, 0.24);
    const height = outer ? random.between(0.42, 0.6) : random.between(0.62, 0.84);
    const hasHead = !outer && i % 3 === 0;
    const bottom = polar(angle, root, 0.05);
    const middle = polar(angle, root + (reach - root) * 0.35, height * 0.62);
    const top = polar(angle, reach, height);
    mesh.tube(
      [bottom, middle, top],
      [0.036, 0.03],
      i % 3 === 0 ? PALETTE.dryGrassDark : PALETTE.dryGrass,
      { sides: 3 },
    );
    if (hasHead) {
      const along = new Vector3().subVectors(top, middle).normalize();
      const point = (distance: number) => top.clone().addScaledVector(along, distance);
      mesh.tube([point(-0.1), point(-0.02), point(0.1)], [0.012, 0.034], PALETTE.seedHead);
    }
  }
  return mesh.build();
}

export function createBush(seed: number): BufferGeometry {
  const random = createRandom(seed);
  const mesh = new MeshBuilder();
  addMound(mesh, random, 0.46, 0.14);

  const addClump = (x: number, z: number, radius: number, height: number) => {
    const sides = 7;
    const center = { x, z };
    const turn = random.between(0, TURN);
    const bumps = Array.from({ length: sides }, () => random.between(0.86, 1));
    const at = (scale: number, y: number, drip = 0) =>
      ring({
        y: height * y,
        radius: (i) => radius * scale * (bumps[i] ?? 1),
        sides,
        center,
        turn,
        lift: (i) => (i % 2 === 0 ? -drip : drip),
      });
    const bottom = at(0.72, 0.05);
    const belly = at(1, 0.42);
    const snowLine = at(0.86, 0.7, 0.04);
    const snowTop = at(0.5, 0.95);
    mesh.band(bottom, belly, PALETTE.bushDark);
    mesh.band(belly, snowLine, PALETTE.bush);
    mesh.band(snowLine, snowTop, PALETTE.snow);
    mesh.tip(snowTop, new Vector3(x, height, z), PALETTE.snow);

    for (let i = 0; i < 2; i++) {
      const angle = turn + ((i + random.between(0.2, 0.8)) / 2) * TURN;
      const berry = polar(angle, radius * 0.93, height * random.between(0.4, 0.6));
      berry.x += x;
      berry.z += z;
      const size = 0.032;
      const waist = ring({ y: berry.y, radius: size, sides: 4, center: berry, turn: angle });
      mesh.tip(waist, berry.clone().setY(berry.y + size), PALETTE.berry);
      mesh.underside(waist, berry.clone().setY(berry.y - size), PALETTE.berry);
    }
  };

  const turn = random.between(0, TURN);
  addClump(0, 0, 0.25, random.between(0.52, 0.62));
  for (let i = 0; i < 3; i++) {
    const { x, z } = polar(turn + ((i + random.between(-0.12, 0.12)) / 3) * TURN, 0.25, 0);
    addClump(x, z, random.between(0.18, 0.225), random.between(0.32, 0.46));
  }
  return mesh.build();
}

export function createDeadTree(seed: number): BufferGeometry {
  const random = createRandom(seed);
  const mesh = new MeshBuilder();
  addMound(mesh, random, 0.32, 0.22);

  const height = random.between(1.25, 1.5);
  const lean = random.between(0, TURN);
  const trunk = [
    new Vector3(0, 0, 0),
    polar(lean, 0.05, height * 0.38),
    polar(lean + 2, 0.05, height * 0.7),
    polar(lean + 0.6, 0.12, height),
  ];
  mesh.tube(trunk, [0.12, 0.085, 0.055], PALETTE.deadWood, { sides: 5 });

  /** Śnieg leży na gałęzi, więc rysujemy go jako cieńszą rurkę tuż nad nią. */
  const addSnow = (from: Vector3, to: Vector3, radius: number) => {
    const lifted = (t: number) =>
      from
        .clone()
        .lerp(to, t)
        .setY(from.y + (to.y - from.y) * t + radius * 1.3);
    mesh.tube([lifted(0.12), lifted(0.5), lifted(0.95)], [radius * 0.8, radius], PALETTE.snow, {
      flatness: 0.8,
    });
  };

  const branches = 5;
  for (let i = 0; i < branches; i++) {
    const level = 0.36 + (i / branches) * 0.52;
    const angle = lean + i * 2.4 + random.between(-0.35, 0.35);
    const reach = random.between(0.34, 0.45) * (1 - 0.35 * (i / branches));
    const y = height * level;
    const start = polar(angle, 0.02, y);
    const elbow = polar(angle, reach * 0.55, y + random.between(0.06, 0.12));
    const end = polar(angle + random.between(-0.25, 0.25), reach, y + random.between(0.24, 0.34));
    mesh.tube([start, elbow, end], [0.05, 0.04], PALETTE.deadWoodDark);
    addSnow(start, elbow, 0.056);
    addSnow(elbow, end, 0.042);
    const twig = polar(angle + (i % 2 === 0 ? 0.6 : -0.6), reach * 0.95, elbow.y + 0.05);
    mesh.tube([elbow, twig], [0.03], PALETTE.deadWoodDark, { sides: 3 });
  }
  return mesh.build();
}

type SpruceShape = {
  height: number;
  /** Wysokość, na której zaczynają się gałęzie. */
  crownStart: number;
  radius: number;
  tiers: number;
  /** Ramiona gwiazdy w każdym piętrze gałęzi. */
  points: number;
  trunkRadius: number;
  /** Część piętra przykryta śniegiem, od pnia na zewnątrz. */
  snow: number;
  needles: string;
  shade: string;
};

function addSpruce(mesh: MeshBuilder, random: Random, shape: SpruceShape): void {
  const { height, crownStart, radius, tiers, points, trunkRadius, needles, shade } = shape;
  const leanAngle = random.between(0, TURN);
  const lean = random.between(0, 0.03);
  const axis = (y: number) => polar(leanAngle, lean * (y / height), y);
  mesh.tube([axis(0), axis(crownStart + 0.3)], [trunkRadius], PALETTE.bark, { sides: 6 });

  const crown = height - crownStart;
  const step = crown / (tiers + 0.7);
  for (let tier = 0; tier < tiers; tier++) {
    const bottom = crownStart + tier * step;
    const top = tier === tiers - 1 ? height : bottom + step * 1.75;
    const size = radius * (1 - 0.72 * (tier / (tiers - 1)) ** 0.9);
    const center = axis(bottom);
    const sides = points * 2;
    const turn = random.between(0, TURN);
    const arms = Array.from({ length: sides }, (_, i) =>
      i % 2 === 0 ? random.between(0.9, 1) : random.between(0.68, 0.76),
    );
    const droop = step * 0.22;
    const lift = (i: number) => (i % 2 === 0 ? -droop : droop);
    const rim = ring({
      y: bottom,
      radius: (i) => size * (arms[i] ?? 1),
      sides,
      center,
      turn,
      lift,
    });

    // Granica śniegu leży na powierzchni piętra, tylko trochę nad igłami.
    const apex = axis(top);
    const covered = rim.map((point, i) => {
      const share = shape.snow + (i % 2 === 0 ? 0.06 : -0.12) + random.between(-0.05, 0.05);
      const edge = apex.clone().lerp(point, share);
      edge.y += 0.012;
      return edge;
    });
    mesh.underside(rim, axis(bottom + step * 0.4), shade);
    mesh.band(rim, covered, needles);
    mesh.tip(covered, apex, PALETTE.snow);
  }
}

export function createSmallTree(seed: number): BufferGeometry {
  const random = createRandom(seed);
  const mesh = new MeshBuilder();
  addMound(mesh, random, 0.3, 0.2);
  addSpruce(mesh, random, {
    height: random.between(1.05, 1.3),
    crownStart: 0.3,
    radius: random.between(0.33, 0.37),
    tiers: 3,
    points: 5,
    trunkRadius: 0.06,
    snow: 0.74,
    needles: PALETTE.spruceYoung,
    shade: PALETTE.spruceYoungDark,
  });
  return mesh.build();
}

export function createLargeTree(seed: number): BufferGeometry {
  const random = createRandom(seed);
  const mesh = new MeshBuilder();
  addMound(mesh, random, 0.36, 0.24);
  addSpruce(mesh, random, {
    height: random.between(2.5, 2.95),
    crownStart: 0.62,
    radius: random.between(0.45, 0.48),
    tiers: 5,
    points: 6,
    trunkRadius: 0.11,
    snow: 0.8,
    needles: PALETTE.spruce,
    shade: PALETTE.spruceDark,
  });
  return mesh.build();
}
