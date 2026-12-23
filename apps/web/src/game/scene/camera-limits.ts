import type { GroundBounds, GroundPoint } from './grid';

const degrees = (value: number) => (value * Math.PI) / 180;

/** Kąt biegunowy: 0 to widok prosto z góry, 90 stopni to poziom ziemi. */
export const CAMERA_LIMITS = {
  minDistance: 6,
  maxDistance: 42,
  minPolarAngle: degrees(12),
  maxPolarAngle: degrees(75),
} as const;

export const DEFAULT_VIEW = {
  distance: 16,
  polarAngle: degrees(72),
  /** 0 to kamera na południe od celu, wartości dodatnie przesuwają ją na wschód. */
  azimuth: degrees(28),
} as const;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Najbliższy punkt mapy, na który może patrzeć kamera. */
export function clampTarget({ x, z }: GroundPoint, bounds: GroundBounds): GroundPoint {
  return { x: clamp(x, bounds.minX, bounds.maxX), z: clamp(z, bounds.minZ, bounds.maxZ) };
}

export type CameraView = { distance: number; polarAngle: number; azimuth: number };

/** Pozycja kamery patrzącej na punkt ziemi, z zoomem i nachyleniem w dozwolonym zakresie. */
export function cameraPosition(
  target: GroundPoint,
  view: CameraView = DEFAULT_VIEW,
): [x: number, y: number, z: number] {
  const distance = clamp(view.distance, CAMERA_LIMITS.minDistance, CAMERA_LIMITS.maxDistance);
  const polar = clamp(view.polarAngle, CAMERA_LIMITS.minPolarAngle, CAMERA_LIMITS.maxPolarAngle);
  const radius = distance * Math.sin(polar);
  return [
    target.x + radius * Math.sin(view.azimuth),
    distance * Math.cos(polar),
    target.z + radius * Math.cos(view.azimuth),
  ];
}
