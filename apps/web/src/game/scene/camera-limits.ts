import type { GroundBounds, GroundPoint } from './grid';

export type CameraLimits = {
  minDistance: number;
  maxDistance: number;
  minPolarAngle: number;
  maxPolarAngle: number;
};

export type CameraView = {
  distance: number;
  polarAngle: number;
  /** 0 to kamera na południe od celu, wartości dodatnie przesuwają ją na wschód. */
  azimuth: number;
};

const degrees = (value: number) => (value * Math.PI) / 180;

/** Podglądy modeli i kreator postaci; gra ma `gameCamera`. Kąt biegunowy: 0 to widok prosto z góry, 90 stopni to poziom ziemi. */
export const CAMERA_LIMITS: CameraLimits = {
  minDistance: 6,
  maxDistance: 42,
  minPolarAngle: degrees(12),
  maxPolarAngle: degrees(75),
};

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Najbliższy punkt mapy, na który może patrzeć kamera. */
export function clampTarget({ x, z }: GroundPoint, bounds: GroundBounds): GroundPoint {
  return { x: clamp(x, bounds.minX, bounds.maxX), z: clamp(z, bounds.minZ, bounds.maxZ) };
}

/** Pozycja kamery patrzącej na punkt ziemi, z zoomem i nachyleniem w dozwolonym zakresie. */
export function cameraPosition(
  target: GroundPoint,
  view: CameraView,
  limits: CameraLimits = CAMERA_LIMITS,
): [x: number, y: number, z: number] {
  const distance = clamp(view.distance, limits.minDistance, limits.maxDistance);
  const polar = clamp(view.polarAngle, limits.minPolarAngle, limits.maxPolarAngle);
  const radius = distance * Math.sin(polar);
  return [
    target.x + radius * Math.sin(view.azimuth),
    distance * Math.cos(polar),
    target.z + radius * Math.cos(view.azimuth),
  ];
}
