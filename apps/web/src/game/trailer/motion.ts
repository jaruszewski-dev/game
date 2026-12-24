import { CatmullRomCurve3, Vector3 } from 'three';

export const mix = (from: number, to: number, share: number) => from + (to - from) * share;

/** Postęp od 0 do 1 między dwiema chwilami. */
export const progress = (time: number, from: number, to: number) =>
  Math.min(Math.max((time - from) / (to - from), 0), 1);

export const smooth = (t: number) => t * t * (3 - 2 * t);

/** Wyskakuje trochę ponad 1 i wraca. */
export const pop = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;

type Point = readonly [x: number, y: number, z: number];
type CameraKey = { time: number; position: Point; target: Point };

export type CameraPath = (time: number) => { position: Vector3; target: Vector3 };

/**
 * Gładki przejazd przez kolejne punkty. Kamera już jedzie, gdy podmuch odsłania kadr, i jedzie
 * dalej, gdy go zasłania, więc nie widać ruszania ani hamowania.
 */
export function cameraPath(keys: readonly CameraKey[]): CameraPath {
  const curve = (points: readonly Point[]) =>
    new CatmullRomCurve3(
      points.map((point) => new Vector3(...point)),
      false,
      'centripetal',
    );
  const positions = curve(keys.map((key) => key.position));
  const targets = curve(keys.map((key) => key.target));
  const last = keys.length - 1;

  // Monotoniczna krzywa czasu (Fritsch-Carlson): tempo zmienia się płynnie w każdym punkcie.
  const slopes = keys.slice(1).map((key, i) => 1 / (key.time - (keys[i]?.time ?? 0)));
  const speeds = keys.map((_, i) => {
    const before = slopes[i - 1];
    const after = slopes[i];
    if (before === undefined) return after ?? 0;
    if (after === undefined) return before;
    return (2 * before * after) / (before + after);
  });
  const share = (time: number) => {
    const i = Math.max(
      keys.findLastIndex((key, index) => index < last && key.time <= time),
      0,
    );
    const from = keys[i]?.time ?? 0;
    const width = (keys[i + 1]?.time ?? from + 1) - from;
    const t = Math.min(Math.max((time - from) / width, 0), 1);
    const enter = (speeds[i] ?? 0) * width;
    const leave = (speeds[i + 1] ?? 0) * width;
    const eased =
      (t ** 3 - 2 * t ** 2 + t) * enter + (3 - 2 * t) * t ** 2 + (t ** 3 - t ** 2) * leave;
    return (i + eased) / last;
  };
  return (time) => {
    const at = share(time);
    return { position: positions.getPoint(at), target: targets.getPoint(at) };
  };
}
