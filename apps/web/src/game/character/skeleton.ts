import { Bone, Vector3 } from 'three';

/** `x` dodatnie to lewa strona postaci. W pozie wyjściowej patrzy na +Z i ma opuszczone ręce. */
const JOINTS = {
  hips: { parent: null, at: [0, 0.43, 0] },
  legLeft: { parent: 'hips', at: [0.088, 0.43, 0] },
  shinLeft: { parent: 'legLeft', at: [0.088, 0.24, 0] },
  legRight: { parent: 'hips', at: [-0.088, 0.43, 0] },
  shinRight: { parent: 'legRight', at: [-0.088, 0.24, 0] },
  torso: { parent: 'hips', at: [0, 0.48, 0] },
  head: { parent: 'torso', at: [0, 0.85, 0] },
  armLeft: { parent: 'torso', at: [0.185, 0.75, 0] },
  forearmLeft: { parent: 'armLeft', at: [0.185, 0.57, 0] },
  armRight: { parent: 'torso', at: [-0.185, 0.75, 0] },
  forearmRight: { parent: 'armRight', at: [-0.185, 0.57, 0] },
  tool: { parent: 'torso', at: [0, 0.48, 0] },
} as const satisfies Record<
  string,
  { parent: string | null; at: readonly [number, number, number] }
>;

export type JointId = keyof typeof JOINTS;
export const JOINT_IDS = Object.keys(JOINTS) as JointId[];

/** Położenie stawu w pozie wyjściowej, w układzie całego modelu. */
export const jointPosition = (id: JointId) => new Vector3(...JOINTS[id].at);

/** Odległość od łokcia do środka dłoni i od kolana do podeszwy. */
export const LIMBS = {
  arm: { upper: 0.18, lower: 0.19 },
  leg: { upper: 0.19, lower: 0.24 },
} as const;

export function createBones(): Record<JointId, Bone> {
  const bones = {} as Record<JointId, Bone>;
  for (const id of JOINT_IDS) {
    const { parent } = JOINTS[id];
    const bone = new Bone();
    bone.name = id;
    bone.position.copy(jointPosition(id));
    if (parent) {
      bone.position.sub(jointPosition(parent));
      bones[parent].add(bone);
    }
    bones[id] = bone;
  }
  return bones;
}
