import { Quaternion, Vector3 } from 'three';

const DOWN = new Vector3(0, -1, 0);

export type LimbPose = { upper: Quaternion; lower: Quaternion };

/**
 * Zgina kończynę z dwóch części, wiszącą w spoczynku w dół, tak żeby jej koniec trafił w `target`
 * (względem barku lub biodra). Za daleki cel oznacza wyprostowaną kończynę w jego stronę.
 * `bend` to strona, w którą wychodzi łokieć lub kolano.
 */
export function bendLimb(
  target: Vector3,
  bend: Vector3,
  { upper, lower }: { upper: number; lower: number },
): LimbPose {
  const reach = Math.min(Math.max(target.length(), Math.abs(upper - lower) + 0.01), upper + lower);
  const toward = target.clone().normalize();
  const along = (upper ** 2 - lower ** 2 + reach ** 2) / (2 * reach);
  const aside = Math.sqrt(Math.max(0, upper ** 2 - along ** 2));
  const sideways = bend.clone().addScaledVector(toward, -bend.dot(toward)).normalize();
  const middle = toward.clone().multiplyScalar(along).addScaledVector(sideways, aside);

  const upperTurn = new Quaternion().setFromUnitVectors(DOWN, middle.clone().normalize());
  const rest = toward
    .multiplyScalar(reach)
    .sub(middle)
    .normalize()
    .applyQuaternion(upperTurn.clone().invert());
  return { upper: upperTurn, lower: new Quaternion().setFromUnitVectors(DOWN, rest) };
}
