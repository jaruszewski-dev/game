import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, type InstancedMesh, Matrix4, Object3D } from 'three';
import { createRandom } from '../models/random';
import { mix, progress } from './motion';
import type { StageClock } from './stage-clock';
import type { ShotId } from './timeline';

type Point = { x: number; y: number; z: number };

/** Garść drobinek wyrzuconych w jednej chwili: śnieg, ziemia, trawa, nasiona, plony. */
export type Burst = {
  shot: ShotId;
  time: number;
  from: Point;
  colors: readonly string[];
  count: number;
  size: number;
  /** Rozrzut miejsca startu. */
  radius: number;
} & (
  | { kind: 'scatter'; speed: number; up: number }
  /** Lecą łukiem do `to` i tam znikają. */
  | { kind: 'throw'; to: Point; spread: number; arc: number; flight: number }
);

const GRAVITY = 5.5;
const HIDDEN = new Matrix4().makeScale(0, 0, 0);

type Bit = {
  burst: Burst;
  color: Color;
  start: Point;
  /** Prędkość albo punkt docelowy. */
  goal: Point;
  delay: number;
  size: number;
  spin: number;
};

function bitsOf(burst: Burst, seed: number): Bit[] {
  const random = createRandom(seed + 500);
  return Array.from({ length: burst.count }, (_, i) => {
    const turn = random.between(0, Math.PI * 2);
    const far = burst.radius * Math.sqrt(random.between(0, 1));
    const start = {
      x: burst.from.x + far * Math.cos(turn),
      y: burst.from.y + random.between(-0.3, 0.3) * burst.radius,
      z: burst.from.z + far * Math.sin(turn),
    };
    const goal =
      burst.kind === 'scatter'
        ? {
            x: Math.cos(turn) * burst.speed * random.between(0.3, 1),
            y: burst.up * random.between(0.4, 1),
            z: Math.sin(turn) * burst.speed * random.between(0.3, 1),
          }
        : {
            x: burst.to.x + random.between(-1, 1) * burst.spread,
            y: burst.to.y,
            z: burst.to.z + random.between(-1, 1) * burst.spread,
          };
    return {
      burst,
      color: new Color(burst.colors[i % burst.colors.length]),
      start,
      goal,
      delay: random.between(0, burst.kind === 'throw' ? 0.18 : 0.05),
      size: burst.size * random.between(0.6, 1.2),
      spin: random.between(-6, 6),
    };
  });
}

/** Położenie drobinki wprost z czasu, więc klatki można rysować w dowolnej kolejności. */
function place(helper: Object3D, bit: Bit, age: number): boolean {
  const { burst, start, goal } = bit;
  if (age < 0) return false;
  if (burst.kind === 'throw') {
    const t = age / burst.flight;
    if (t >= 1) return false;
    helper.position.set(
      mix(start.x, goal.x, t),
      mix(start.y, goal.y, t) + burst.arc * 4 * t * (1 - t),
      mix(start.z, goal.z, t),
    );
    helper.scale.setScalar(bit.size * Math.min(1, (1 - t) * 5));
  } else {
    const drag = (1 - Math.exp(-1.8 * age)) / 1.8;
    const y = start.y + goal.y * age - (GRAVITY / 2) * age * age;
    if (y < -0.1) return false;
    helper.position.set(start.x + goal.x * drag, y, start.z + goal.z * drag);
    helper.scale.setScalar(bit.size * (1 - progress(age, 0.5, 1.2)));
  }
  helper.rotation.set(bit.spin * age, bit.spin + bit.spin * age * 0.7, 0);
  helper.updateMatrix();
  return helper.scale.x > 0.0005;
}

export function Bursts({ bursts, clock }: { bursts: readonly Burst[]; clock: StageClock }) {
  const bits = useMemo(() => bursts.flatMap(bitsOf), [bursts]);
  const mesh = useRef<InstancedMesh>(null);

  useFrame(() => {
    const instances = mesh.current;
    if (!instances) return;
    const helper = new Object3D();
    const { shot, time } = clock.cue;
    bits.forEach((bit, index) => {
      const visible =
        bit.burst.shot === shot && place(helper, bit, time - bit.burst.time - bit.delay);
      instances.setMatrixAt(index, visible ? helper.matrix : HIDDEN);
      instances.setColorAt(index, bit.color);
    });
    instances.instanceMatrix.needsUpdate = true;
    if (instances.instanceColor) instances.instanceColor.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, bits.length]}
      frustumCulled={false}
      castShadow
    >
      <icosahedronGeometry args={[1, 0]} />
      <meshLambertMaterial />
    </instancedMesh>
  );
}
