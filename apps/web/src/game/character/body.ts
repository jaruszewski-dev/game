import { BufferAttribute, type BufferGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MeshBuilder } from '../models/mesh-builder';
import { PALETTE } from '../scene/palette';
import type { Appearance, Gender } from './appearance';
import { addHair, STRAND } from './hair';
import { addHead } from './head';
import { blob, box, oval, quilted, solid } from './shapes';
import { JOINT_IDS, type JointId } from './skeleton';

type Outfit = {
  jacket: string;
  seam: string;
  scarf: string;
  scarfStripe: string;
  trim: string;
  mittens: string;
  /** Długi płaszcz porusza się razem z udami, więc mają jego kolor. */
  legs: string;
  /** Mnożnik szerokości tułowia. */
  build: number;
  hem: { bottom: number; flare: number };
};

const OUTFITS: Readonly<Record<Gender, Outfit>> = {
  female: {
    jacket: PALETTE.jacketRed,
    seam: PALETTE.jacketRedSeam,
    scarf: PALETTE.scarfMustard,
    scarfStripe: PALETTE.cream,
    trim: PALETTE.fur,
    mittens: PALETTE.jacketBlue,
    legs: PALETTE.jacketRed,
    build: 0.93,
    hem: { bottom: 0.27, flare: 1.34 },
  },
  male: {
    jacket: PALETTE.jacketBlue,
    seam: PALETTE.jacketBlueSeam,
    scarf: PALETTE.scarfRed,
    scarfStripe: PALETTE.scarfRedDark,
    trim: PALETTE.cream,
    mittens: PALETTE.scarfMustardDark,
    legs: PALETTE.trousers,
    build: 1.05,
    hem: { bottom: 0.36, flare: 1.1 },
  },
};

const TORSO = { width: 0.155, depth: 0.128 } as const;
const BELT = 0.5;

function addJacket(torso: MeshBuilder, hips: MeshBuilder, outfit: Outfit): void {
  const { jacket, seam, scarf, scarfStripe, trim, build, hem } = outfit;
  const width = TORSO.width * build;
  const cloth = { cloth: jacket, seam };
  const waist = build < 1 ? 0.92 : 1;
  const at = (y: number, puff: number) => {
    // Lekko szersza w ramionach, zaokrąglona pod szyją.
    const share = Math.min(1, Math.max(0, (y - BELT) / 0.2));
    const slope = y > 0.76 ? 0.84 : 1;
    const scale = (waist + (1 - waist) * share) * puff * slope;
    return oval(y, width * scale, TORSO.depth * scale, { sides: 10 });
  };
  quilted(torso, { from: BELT, to: 0.82, rows: 4, seam: 0.012 }, at, cloth);

  const skirt = (y: number, puff: number) => {
    const share = (BELT - y) / (BELT - hem.bottom);
    const scale = (waist + (hem.flare - waist) * share) * puff;
    return oval(y, width * scale, (TORSO.depth + 0.012) * scale, { sides: 10 });
  };
  const rows = build < 1 ? 3 : 2;
  quilted(hips, { from: hem.bottom, to: BELT + 0.01, rows, seam: 0.012 }, skirt, cloth);
  if (build < 1) {
    // Futrzany brzeg płaszcza.
    solid(
      hips,
      [
        skirt(hem.bottom - 0.02, 0.98),
        skirt(hem.bottom + 0.005, 1.08),
        skirt(hem.bottom + 0.035, 0.98),
      ],
      trim,
    );
  }

  const beltAt = (y: number) =>
    oval(y, width * waist + 0.008, TORSO.depth * waist + 0.008, { sides: 10 });
  solid(torso, [beltAt(BELT - 0.018), beltAt(BELT + 0.024)], PALETTE.leather);
  const front = TORSO.depth;
  box(torso, new Vector3(0, BELT + 0.003, front + 0.002), [0.056, 0.05, 0.02], PALETTE.brass);
  for (const y of [0.585, 0.665, 0.745]) {
    box(torso, new Vector3(0, y, front - 0.002), [0.026, 0.026, 0.024], PALETTE.brass);
  }

  // Szalik: gruby zwój na szyi i koniec opadający na lewą pierś.
  const wrap = (y: number, scale: number) =>
    oval(y, 0.135 * scale, 0.128 * scale, { z: 0.008, sides: 10 });
  solid(
    torso,
    [wrap(0.785, 0.86), wrap(0.808, 1.06), wrap(0.838, 1.04), wrap(0.862, 0.94), wrap(0.893, 0.8)],
    [scarf, scarf, scarfStripe, scarf],
  );
  const tail = (y: number, z: number, color: string, height: number) =>
    box(torso, new Vector3(0.072, y, z), [0.066, height, 0.03], color);
  tail(0.745, 0.13, scarf, 0.11);
  tail(0.675, 0.134, scarfStripe, 0.03);
  tail(0.645, 0.135, scarf, 0.03);
  tail(0.62, 0.135, scarfStripe, 0.02);
}

function addArm(upper: MeshBuilder, lower: MeshBuilder, side: 1 | -1, outfit: Outfit): void {
  const x = side * 0.185;
  const cloth = { cloth: outfit.jacket, seam: outfit.seam };
  const sleeve = (y: number, puff: number) => {
    const radius = (y > 0.77 ? 0.05 : 0.068) * puff;
    return oval(y, radius, radius, { x, sides: 7 });
  };
  quilted(upper, { from: 0.55, to: 0.805, rows: 3, seam: 0.012 }, sleeve, cloth);
  quilted(lower, { from: 0.45, to: 0.6, rows: 2, seam: 0.012 }, sleeve, cloth);
  const mitten = (y: number, radius: number) => oval(y, radius, radius * 1.12, { x, sides: 7 });
  solid(lower, [mitten(0.438, 0.064), mitten(0.468, 0.068)], outfit.trim);
  solid(
    lower,
    [mitten(0.322, 0.03), mitten(0.348, 0.056), mitten(0.4, 0.06), mitten(0.445, 0.046)],
    outfit.mittens,
  );
  blob(lower, new Vector3(x - side * 0.03, 0.402, 0.052), 0.024, outfit.mittens, {
    sides: 5,
    height: 0.034,
  });
}

function addLeg(upper: MeshBuilder, lower: MeshBuilder, side: 1 | -1, cloth: string): void {
  const x = side * 0.088;
  const at = (y: number, radius: number, depth = radius, z = 0) =>
    oval(y, radius, depth, { x, z, sides: 8 });
  solid(upper, [at(0.2, 0.062), at(0.27, 0.066), at(0.43, 0.056)], cloth);
  // Walonki w kaloszach.
  solid(
    lower,
    [
      at(-0.004, 0.07, 0.108, 0.028),
      at(0.03, 0.079, 0.12, 0.03),
      at(0.056, 0.076, 0.114, 0.026),
      at(0.095, 0.07, 0.085, 0.008),
      at(0.225, 0.074),
      at(0.262, 0.08),
      at(0.27, 0.07),
    ],
    [
      PALETTE.galosh,
      PALETTE.galosh,
      PALETTE.feltBoot,
      PALETTE.feltBoot,
      PALETTE.feltBootDark,
      PALETTE.feltBootDark,
    ],
  );
}

/** Każda bryła rusza się z dokładnie jednym stawem. */
function bindTo(geometry: BufferGeometry, joint: JointId): BufferGeometry {
  const { count } = geometry.getAttribute('position');
  const indices = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    indices[i * 4] = JOINT_IDS.indexOf(joint);
    weights[i * 4] = 1;
  }
  geometry.setAttribute('skinIndex', new BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new BufferAttribute(weights, 4));
  return geometry;
}

function merge(geometries: BufferGeometry[], useGroups: boolean): BufferGeometry {
  const merged = mergeGeometries(geometries, useGroups);
  for (const geometry of geometries) geometry.dispose();
  if (!merged) throw new Error('Nie udało się połączyć brył postaci');
  return merged;
}

/** Numery materiałów w geometrii postaci. */
export const BODY_GROUPS = { painted: 0, hair: 1 } as const;

/**
 * Cała postać w jednej geometrii z dwiema grupami: pomalowaną oraz włosami z brwiami,
 * które dostają kolor z materiału.
 */
export function createBodyGeometry({
  gender,
  hairstyle,
}: Pick<Appearance, 'gender' | 'hairstyle'>): BufferGeometry {
  const parts = new Map<JointId, MeshBuilder>();
  const part = (joint: JointId) => {
    const mesh = parts.get(joint) ?? new MeshBuilder();
    parts.set(joint, mesh);
    return mesh;
  };
  const outfit = OUTFITS[gender];
  addJacket(part('torso'), part('hips'), outfit);
  addArm(part('armLeft'), part('forearmLeft'), 1, outfit);
  addArm(part('armRight'), part('forearmRight'), -1, outfit);
  addLeg(part('legLeft'), part('shinLeft'), 1, outfit.legs);
  addLeg(part('legRight'), part('shinRight'), -1, outfit.legs);
  const hair = new MeshBuilder();
  addHead(part('head'), hair, gender, STRAND.dark);
  addHair(hairstyle, hair, part('head'));

  const painted = [...parts].map(([joint, mesh]) => bindTo(mesh.build(), joint));
  return merge([merge(painted, false), bindTo(hair.build(), 'head')], true);
}
