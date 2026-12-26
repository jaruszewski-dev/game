import { CAMERA_LIMITS, type CameraLimits, type CameraView } from './camera-limits';
import type { GroundBounds, GroundPoint } from './grid';

const degrees = (value: number) => (value * Math.PI) / 180;

/** Początek gry. Kierunek i nachylenie są stałe: z południowego zachodu, 42 stopnie w dół. */
export const GAME_VIEW: CameraView = {
  distance: 27,
  polarAngle: degrees(48),
  azimuth: degrees(-45),
};

const FOV = 28;
const MIN_DISTANCE = 14;

export type GameCamera = Pick<CameraLimits, 'minDistance' | 'maxDistance'> & {
  fov: number;
  fog: [near: number, far: number];
};

/** Największe oddalenie pokazuje całą mapę, gdy kamera patrzy na jej środek. */
export function gameCamera({ minX, maxX, minZ, maxZ }: GroundBounds): GameCamera {
  const maxDistance = 2 * Math.hypot(maxX - minX, maxZ - minZ);
  return {
    fov: FOV,
    minDistance: MIN_DISTANCE,
    maxDistance,
    fog: [1.2 * maxDistance, 2 * maxDistance],
  };
}

export const gameCameraLimits = ({ minDistance, maxDistance }: GameCamera): CameraLimits => ({
  ...CAMERA_LIMITS,
  minDistance,
  maxDistance,
});

/**
 * Punkt ziemi pod kursorem względem celu kamery; `null` nad horyzontem. Kursor od -1 do 1,
 * w górę i w prawo, a poza oknem dalej.
 */
export function groundOffset(
  ndc: { x: number; y: number },
  distance: number,
  aspect: number,
): GroundPoint | null {
  const { polarAngle, azimuth } = GAME_VIEW;
  const [sin, cos] = [Math.sin(polarAngle), Math.cos(polarAngle)];
  const slope = Math.tan(degrees(FOV) / 2);
  const up = ndc.y * slope;
  // O ile promień opada na jednostkę drogi w głąb ekranu.
  const descent = cos - up * sin;
  if (descent <= 1e-6) return null;
  const depth = (distance * cos) / descent;
  const forward = depth * (sin + up * cos) - distance * sin;
  const right = depth * ndc.x * slope * aspect;
  return {
    x: right * Math.cos(azimuth) - forward * Math.sin(azimuth),
    z: -right * Math.sin(azimuth) - forward * Math.cos(azimuth),
  };
}
