import {
  AnimationClip,
  Euler,
  Matrix4,
  Quaternion,
  QuaternionKeyframeTrack,
  Vector3,
  VectorKeyframeTrack,
} from 'three';
import { bendLimb } from './limb';
import { type JointId, jointPosition, LIMBS } from './skeleton';
import type { ToolId } from './tools';
import { WALK_SPEED } from './walk-speed';

/** `chop` rąbie drzewa i krzaki, `mow` kosi trawę, `till` kopie grządkę, `sow` sieje. */
export const WORK_ANIMATIONS = ['chop', 'mow', 'till', 'sow'] as const;
export const CHARACTER_ANIMATIONS = ['idle', 'walk', ...WORK_ANIMATIONS] as const;
export type WorkAnimation = (typeof WORK_ANIMATIONS)[number];
export type CharacterAnimation = (typeof CHARACTER_ANIMATIONS)[number];

export const TOOL_OF: Readonly<Partial<Record<CharacterAnimation, ToolId>>> = {
  chop: 'axe',
  mow: 'scythe',
  till: 'hoe',
  sow: 'seedBag',
};

export { WALK_SPEED };

type Angles = readonly [x: number, y: number, z: number];
type Point = readonly [x: number, y: number, z: number];
type Pair<T> = { left: T; right: T };

type Pose = {
  /** Przesunięcie bioder względem pozy wyjściowej. */
  hips: Point;
  torso: Angles;
  head: Angles;
  /** Dłonie w układzie tułowia, którego początek leży w pasie. */
  hands: Pair<Point>;
  /** Stopy w układzie całego modelu. */
  feet: Pair<Point>;
  tool?: { position: Point; turn: Quaternion };
};

type Motion = {
  duration: number;
  /** `phase` idzie od 0 do 1; poza dla 1 jest taka sama jak dla 0. */
  pose(phase: number): Pose;
  /** Chwila pokazywana jako nieruchoma poza, gdy użytkownik ogranicza animacje. */
  stillPhase: number;
  /** Chwila uderzenia albo początek zamachu: wtedy słychać pracę. */
  beatPhase?: number;
};

const TURN = Math.PI * 2;
const wave = (phase: number, shift = 0) => Math.sin((phase + shift) * TURN);
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
const mixPoint = (from: Point, to: Point, share: number): Point => [
  mix(from[0], to[0], share),
  mix(from[1], to[1], share),
  mix(from[2], to[2], share),
];

/** Płynne przejście między kolejnymi wartościami w podanych fazach. */
function curve(phase: number, keys: readonly (readonly [phase: number, value: number])[]): number {
  let previous = keys[0] ?? [0, 0];
  for (const key of keys) {
    if (phase <= key[0]) {
      const width = key[0] - previous[0];
      const t = width === 0 ? 1 : (phase - previous[0]) / width;
      return mix(previous[1], key[1], t * t * (3 - 2 * t));
    }
    previous = key;
  }
  return previous[1];
}

/** Obrót narzędzia: trzonek wzdłuż `along`, ostrze możliwie w stronę `edge`. */
function toolTurn(along: Point, edge: Point): Quaternion {
  const y = new Vector3(...along).normalize();
  const x = new Vector3().crossVectors(y, new Vector3(...edge)).normalize();
  const z = new Vector3().crossVectors(x, y);
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
}

/** Miejsce na trzonku w odległości `distance` od chwytu lewej dłoni. */
const gripAt = (position: Point, turn: Quaternion, distance: number): Point => {
  const { x, y, z } = new Vector3(0, distance, 0).applyQuaternion(turn);
  return [position[0] + x, position[1] + y, position[2] + z];
};

const idle: Motion = {
  duration: 5,
  stillPhase: 0,
  pose(phase) {
    const breath = wave(phase * 2);
    return {
      hips: [0.006 * wave(phase), -0.008 + 0.003 * breath, 0],
      torso: [0.015 * breath, 0.03 * wave(phase), -0.015 * wave(phase)],
      // Rozgląda się raz w lewo, raz w prawo.
      head: [-0.01 * breath, 0.32 * wave(phase) ** 3, 0.03 * wave(phase)],
      hands: {
        left: [0.235, -0.07 + 0.006 * breath, 0.05],
        right: [-0.235, -0.07 + 0.006 * breath, 0.05],
      },
      feet: { left: [0.098, 0, 0.012], right: [-0.098, 0, 0.012] },
    };
  },
};

/** Połowa kroku: najdalsze wysunięcie stopy przed biodra. */
const STEP = 0.15;

const walk: Motion = {
  // Stopa dotyka ziemi przez pół cyklu i cofa się wtedy o dwa `STEP`.
  duration: (STEP * 4) / WALK_SPEED,
  stillPhase: 0.02,
  pose(phase) {
    const foot = (x: number, shift: number): Point => {
      const t = (phase + shift) % 1;
      if (t < 0.5) return [x, 0, STEP * (1 - 4 * t)];
      const swing = (t - 0.5) * 2;
      return [x, 0.085 * Math.sin(swing * Math.PI), -STEP * Math.cos(swing * Math.PI)];
    };
    const swing = wave(phase, 0.25);
    const bounce = Math.cos(phase * 2 * TURN);
    return {
      hips: [0.012 * wave(phase), -0.027 - 0.014 * bounce, 0],
      torso: [0.09, -0.13 * swing, -0.045 * wave(phase)],
      head: [-0.05 + 0.015 * bounce, 0.1 * swing, 0.03 * wave(phase)],
      hands: {
        left: [0.225, -0.05 + 0.025 * Math.abs(swing), 0.05 - 0.17 * swing],
        right: [-0.225, -0.05 + 0.025 * Math.abs(swing), 0.05 + 0.17 * swing],
      },
      feet: { left: foot(0.08, 0), right: foot(-0.08, 0.5) },
    };
  },
};

/** Zamach zza prawego ramienia i uderzenie przed siebie. `depth` pochyla ciało przy uderzeniu. */
function swingDown(depth: number): Motion {
  const raised = {
    position: [-0.07, 0.27, 0.23] as Point,
    turn: toolTurn([-0.64, 0.74, -0.22], [0, 0.3, 1]),
  };
  const struck = {
    position: [-0.02, 0.09, 0.21] as Point,
    turn: toolTurn([-0.02, -0.1, 1], [0, -1, -0.1]),
  };
  return {
    duration: 1.35,
    stillPhase: 0.5,
    beatPhase: 0.67,
    pose(phase) {
      const lift = curve(phase, [
        [0, 0],
        [0.44, 1],
        [0.54, 1],
        [0.68, -0.06],
        [0.76, 0.05],
        [0.84, 0],
        [1, 0],
      ]);
      const position = mixPoint(struck.position, raised.position, lift);
      const turn = struck.turn.clone().slerp(raised.turn, Math.max(0, lift));
      return {
        hips: [0, mix(-0.05 - depth * 0.06, -0.012, lift), mix(-depth * 0.12, 0, lift)],
        torso: [mix(depth, -0.1, lift), mix(0.1, -0.3, lift), 0],
        head: [mix(-depth * 0.5, 0.06, lift), mix(-0.08, 0.26, lift), 0],
        hands: {
          left: position,
          // Prawa dłoń zjeżdża po trzonku w czasie uderzenia.
          right: gripAt(position, turn, mix(0.06, 0.14, lift)),
        },
        feet: { left: [0.115, 0, 0.07], right: [-0.115, 0, -0.05] },
        tool: { position, turn },
      };
    },
  };
}

const SCYTHE = {
  position: [-0.02, 0.2, 0.21] as Point,
  turn: toolTurn([-0.38, -0.74, 0.55], [0.8, 0.14, 0.69]),
};

const mow: Motion = {
  duration: 1.7,
  stillPhase: 0.28,
  beatPhase: 0.08,
  pose(phase) {
    // Szybkie cięcie w lewo, spokojny powrót.
    const sweep = curve(phase, [
      [0, -1],
      [0.08, -1],
      [0.42, 1],
      [0.52, 1],
      [1, -1],
    ]);
    const { position, turn } = SCYTHE;
    return {
      hips: [0.025 * sweep, -0.035, 0],
      torso: [0.1, 0.62 * sweep, 0],
      head: [0.08, -0.25 * sweep, 0],
      hands: { left: position, right: gripAt(position, turn, 0.15) },
      feet: { left: [0.12, 0, 0.05], right: [-0.12, 0, -0.03] },
      tool: { position, turn },
    };
  },
};

const BAG = { position: [0.09, 0.04, 0.23] as Point, turn: new Quaternion() };

const sow: Motion = {
  duration: 1.6,
  stillPhase: 0.55,
  beatPhase: 0.3,
  pose(phase) {
    // 0: dłoń w woreczku, 1: szeroki rzut na prawo.
    const cast = curve(phase, [
      [0, 0],
      [0.14, 0],
      [0.3, 0.35],
      [0.52, 1],
      [0.62, 1],
      [1, 0],
    ]);
    const low = Math.sin(cast * Math.PI);
    const bagHand: Point = [0.07, 0.14, 0.23];
    const thrown: Point = [-0.36, 0.2, 0.2];
    const [x, y, z] = mixPoint(bagHand, thrown, cast);
    return {
      hips: [0, -0.03, 0],
      torso: [mix(0.2, 0.12, cast), mix(0.2, -0.3, cast), 0],
      head: [mix(0.18, 0.06, cast), mix(-0.05, 0.02, cast), 0],
      hands: { left: [0.17, 0.02, 0.23], right: [x, y - 0.06 * low, z + 0.1 * low] },
      feet: { left: [0.1, 0, 0.06], right: [-0.1, 0, -0.04] },
      tool: BAG,
    };
  },
};

const MOTIONS: Readonly<Record<CharacterAnimation, Motion>> = {
  idle,
  walk,
  chop: swingDown(0.2),
  mow,
  till: swingDown(0.42),
  sow,
};

const SIDES = [
  {
    side: 'left',
    sign: 1,
    arm: 'armLeft',
    forearm: 'forearmLeft',
    leg: 'legLeft',
    shin: 'shinLeft',
  },
  {
    side: 'right',
    sign: -1,
    arm: 'armRight',
    forearm: 'forearmRight',
    leg: 'legRight',
    shin: 'shinRight',
  },
] as const;

const FRAMES = 32;

/** Nazwy ścieżek to nazwy stawów, więc klipy pasują też do modelu `.glb` z takim szkieletem. */
function bake(name: CharacterAnimation, { duration, pose }: Motion): AnimationClip {
  const times: number[] = [];
  const turns = new Map<JointId, number[]>();
  const moves = new Map<JointId, number[]>();
  const push = (track: Map<JointId, number[]>, joint: JointId, values: readonly number[]) => {
    const list = track.get(joint) ?? [];
    list.push(...values);
    track.set(joint, list);
  };
  const turned = ([x, y, z]: Angles) =>
    new Quaternion().setFromEuler(new Euler(x, y, z, 'YXZ')).toArray();
  const waist = jointPosition('torso');

  for (let frame = 0; frame <= FRAMES; frame++) {
    const phase = frame / FRAMES;
    const { hips, torso, head, hands, feet, tool } = pose(phase % 1);
    times.push(phase * duration);
    const hipsAt = jointPosition('hips').add(new Vector3(...hips));
    push(moves, 'hips', hipsAt.toArray());
    push(turns, 'torso', turned(torso));
    push(turns, 'head', turned(head));
    if (tool) {
      push(moves, 'tool', tool.position);
      push(turns, 'tool', tool.turn.toArray());
    }
    for (const { side, sign, arm, forearm, leg, shin } of SIDES) {
      const shoulder = jointPosition(arm).sub(waist);
      const elbow = new Vector3(sign * 0.6, -0.5, -0.7);
      const armPose = bendLimb(new Vector3(...hands[side]).sub(shoulder), elbow, LIMBS.arm);
      push(turns, arm, armPose.upper.toArray());
      push(turns, forearm, armPose.lower.toArray());

      const hip = jointPosition(leg).sub(jointPosition('hips')).add(hipsAt);
      const knee = new Vector3(sign * 0.15, 0, 1);
      const legPose = bendLimb(new Vector3(...feet[side]).sub(hip), knee, LIMBS.leg);
      push(turns, leg, legPose.upper.toArray());
      push(turns, shin, legPose.lower.toArray());
    }
  }

  return new AnimationClip(name, duration, [
    ...[...moves].map(
      ([joint, values]) => new VectorKeyframeTrack(`${joint}.position`, times, values),
    ),
    ...[...turns].map(
      ([joint, values]) => new QuaternionKeyframeTrack(`${joint}.quaternion`, times, values),
    ),
  ]);
}

export type CharacterClips = Readonly<Record<CharacterAnimation, AnimationClip>>;

let clips: CharacterClips | undefined;

/** Wspólne dla wszystkich postaci; powstają przy pierwszym użyciu. */
export function characterClips(): CharacterClips {
  clips ??= Object.fromEntries(
    CHARACTER_ANIMATIONS.map((name) => [name, bake(name, MOTIONS[name])]),
  ) as CharacterClips;
  return clips;
}

export const stillTime = (name: CharacterAnimation) =>
  MOTIONS[name].stillPhase * MOTIONS[name].duration;

/** Kiedy w cyklu pracy słychać dźwięk i ile trwa cały cykl, w sekundach. */
export function beatOf(name: CharacterAnimation): { at: number; duration: number } | null {
  const { duration, beatPhase } = MOTIONS[name];
  return beatPhase === undefined ? null : { at: beatPhase * duration, duration };
}
