import { START_MAP, START_MAP_SIZE } from '@osada/game-data';
import { PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { CAMERA_LIMITS, cameraPosition, clampTarget } from './camera-limits';
import { GAME_VIEW, gameCamera, groundOffset, wheelZoom } from './game-camera';
import {
  distanceOutside,
  type GroundBounds,
  type GroundPoint,
  mapBounds,
  tileToWorld,
} from './grid';
import { terrainHeight } from './terrain';

/** Mapa startowa i większa: widok ma wynikać z rozmiaru. */
const SIZES = [START_MAP_SIZE, 40];
const ASPECTS = [1, 16 / 9, 21 / 9];
const GROUND = new Plane(new Vector3(0, 1, 0), 0);
const degrees = (value: number) => (value * Math.PI) / 180;

const corners = ({ minX, maxX, minZ, maxZ }: GroundBounds): GroundPoint[] => [
  { x: minX, z: minZ },
  { x: maxX, z: minZ },
  { x: maxX, z: maxZ },
  { x: minX, z: maxZ },
];
const center = ({ minX, maxX, minZ, maxZ }: GroundBounds): GroundPoint => ({
  x: (minX + maxX) / 2,
  z: (minZ + maxZ) / 2,
});

/** Prawdziwa kamera three.js ustawiona tak jak w grze. */
function cameraAt(target: GroundPoint, distance: number, bounds: GroundBounds, aspect = 16 / 9) {
  const { fov, minDistance, maxDistance } = gameCamera(bounds);
  const camera = new PerspectiveCamera(fov, aspect, 0.5, 400);
  const limits = { ...CAMERA_LIMITS, minDistance, maxDistance };
  camera.position.set(...cameraPosition(target, { ...GAME_VIEW, distance }, limits));
  camera.lookAt(target.x, 0, target.z);
  camera.updateMatrixWorld();
  return camera;
}

const project = ({ x, z }: GroundPoint, camera: PerspectiveCamera) =>
  new Vector3(x, 0, z).project(camera);

/** Punkt ziemi pod kursorem według three.js. */
function groundUnder(ndc: { x: number; y: number }, camera: PerspectiveCamera) {
  const raycaster = new Raycaster();
  raycaster.setFromCamera(new Vector2(ndc.x, ndc.y), camera);
  return raycaster.ray.intersectPlane(GROUND, new Vector3());
}

/** Kąty odczytane z położenia kamery względem celu. */
function anglesOf(camera: PerspectiveCamera, target: GroundPoint) {
  const { x, y, z } = camera.position;
  const [dx, dz] = [x - target.x, z - target.z];
  return {
    distance: Math.hypot(dx, y, dz),
    polarAngle: Math.atan2(Math.hypot(dx, dz), y),
    azimuth: Math.atan2(dx, dz),
  };
}

function expectGameAngles(camera: PerspectiveCamera, target: GroundPoint, distance: number) {
  const actual = anglesOf(camera, target);
  expect(actual.distance).toBeCloseTo(distance);
  expect(actual.polarAngle).toBeCloseTo(degrees(48));
  expect(actual.azimuth).toBeCloseTo(degrees(-45));
}

describe.each(SIZES)('widok gry na mapie %d', (size) => {
  const bounds = mapBounds(size);
  const { minDistance, maxDistance } = gameCamera(bounds);
  const targets = [center(bounds), ...corners(bounds)];
  const distances = [minDistance, 27, 50, maxDistance];

  it('kierunek i nachylenie są te same przy każdym celu i zoomie', () => {
    for (const target of targets) {
      for (const distance of distances) {
        expectGameAngles(cameraAt(target, distance, bounds), target, distance);
      }
    }
  });

  it('kamera stoi na południowy zachód od celu, a góra ekranu to północny wschód', () => {
    for (const target of targets) {
      const camera = cameraAt(target, 27, bounds);
      expect(camera.position.x).toBeLessThan(target.x);
      expect(camera.position.z).toBeGreaterThan(target.z);
      const northEast = project({ x: target.x + 2, z: target.z - 2 }, camera);
      expect(northEast.x).toBeCloseTo(0);
      expect(northEast.y).toBeGreaterThan(0);
      const southEast = project({ x: target.x + 2, z: target.z + 2 }, camera);
      expect(southEast.x).toBeGreaterThan(0);
      expect(southEast.y).toBeCloseTo(0);
    }
  });

  it('zoom ma granice od 14 do dwóch przekątnych mapy', () => {
    expect(minDistance).toBe(14);
    expect(maxDistance).toBeCloseTo(2 * Math.hypot(size, size));
    const target = center(bounds);
    expectGameAngles(cameraAt(target, 0, bounds), target, minDistance);
    expectGameAngles(cameraAt(target, 1e9, bounds), target, maxDistance);
  });

  // Przy dokładnie kwadratowym oknie rogi wystają o 0,3%, stąd najwęższe okno 4:3.
  it.each([4 / 3, 16 / 9, 21 / 9])(
    'największe oddalenie ze środka pokazuje całą mapę (proporcje %d)',
    (aspect) => {
      const camera = cameraAt(center(bounds), maxDistance, bounds, aspect);
      for (const corner of corners(bounds)) {
        const { x, y, z } = project(corner, camera);
        expect(Math.max(Math.abs(x), Math.abs(y), Math.abs(z))).toBeLessThan(1);
      }
    },
  );

  it('mgła zaczyna się dopiero za mapą oglądaną z największego oddalenia', () => {
    const [near, far] = gameCamera(bounds).fog;
    expect(near).toBeCloseTo(1.2 * maxDistance);
    expect(far).toBeCloseTo(2 * maxDistance);
    const camera = cameraAt(center(bounds), maxDistance, bounds);
    for (const { x, z } of corners(bounds)) {
      expect(camera.position.distanceTo(new Vector3(x, 0, z))).toBeLessThan(near);
    }
  });

  it('kamera jest nad terenem także przy rogach mapy', () => {
    for (const target of targets) {
      for (const distance of [minDistance, maxDistance]) {
        const { x, y, z } = cameraAt(target, distance, bounds).position;
        expect(y).toBeGreaterThan(terrainHeight(x, z, bounds) + 1);
      }
    }
  });
});

describe('widok początkowy', () => {
  it('ma ustalony kierunek, nachylenie i zoom', () => {
    expect(GAME_VIEW.azimuth).toBeCloseTo(degrees(-45));
    expect(GAME_VIEW.polarAngle).toBeCloseTo(degrees(48));
    expect(GAME_VIEW.distance).toBe(27);
    expect(gameCamera(mapBounds(START_MAP_SIZE)).fov).toBe(28);
  });

  it('celuje w pole startowe, które leży na mapie', () => {
    const bounds = mapBounds(START_MAP_SIZE);
    const start = tileToWorld(START_MAP.start);
    expect(clampTarget(start, bounds)).toEqual(start);
    const onScreen = project(start, cameraAt(start, GAME_VIEW.distance, bounds));
    expect(onScreen.x).toBeCloseTo(0);
    expect(onScreen.y).toBeCloseTo(0);
  });
});

describe('punkt ziemi pod kursorem', () => {
  const bounds = mapBounds(START_MAP_SIZE);
  const target = { x: 6, z: 18 };
  const distances = [14, 27, gameCamera(bounds).maxDistance];

  it('na środku ekranu to cel kamery', () => {
    for (const distance of distances) {
      const offset = groundOffset({ x: 0, y: 0 }, distance, 16 / 9);
      expect(offset?.x).toBeCloseTo(0);
      expect(offset?.z).toBeCloseTo(0);
    }
  });

  it('zgadza się z three.js, także gdy kursor wyjdzie poza okno', () => {
    for (const aspect of ASPECTS) {
      for (const distance of distances) {
        const camera = cameraAt(target, distance, bounds, aspect);
        for (const x of [-1.5, -1, -0.3, 0, 0.6, 1, 1.5]) {
          for (const y of [-2, -1, -0.4, 0, 0.5, 1, 2]) {
            const expected = groundUnder({ x, y }, camera);
            const offset = groundOffset({ x, y }, distance, aspect);
            expect(expected).not.toBeNull();
            expect(offset?.x).toBeCloseTo((expected?.x ?? Number.NaN) - target.x, 4);
            expect(offset?.z).toBeCloseTo((expected?.z ?? Number.NaN) - target.z, 4);
          }
        }
      }
    }
  });

  it('nad horyzontem nie istnieje', () => {
    const camera = cameraAt(target, 27, bounds);
    for (const x of [-1, 0, 1]) {
      for (const y of [4, 10]) {
        expect(groundUnder({ x, y }, camera)).toBeNull();
        expect(groundOffset({ x, y }, 27, 16 / 9)).toBeNull();
      }
    }
  });
});

describe('przesuwanie widoku', () => {
  const bounds = mapBounds(START_MAP_SIZE);
  const aspect = 16 / 9;
  const start = { x: 12, z: 12 };

  /** Cel kamery, przy którym punkt chwycony w `from` trafia pod `to`. */
  function pan(from: { x: number; y: number }, to: { x: number; y: number }, distance: number) {
    const grabbed = groundOffset(from, distance, aspect);
    const under = groundOffset(to, distance, aspect);
    if (!grabbed || !under) throw new Error('Kursor jest nad horyzontem');
    const anchor = { x: start.x + grabbed.x, z: start.z + grabbed.z };
    const target = clampTarget({ x: anchor.x - under.x, z: anchor.z - under.z }, bounds);
    return { anchor, target };
  }

  it.each([
    ['w górę', { x: 0.1, y: -0.3 }, { x: 0.1, y: 0.4 }],
    ['w dół', { x: 0.1, y: 0.4 }, { x: 0.1, y: -0.3 }],
    ['w lewo', { x: 0.4, y: 0.2 }, { x: -0.3, y: 0.2 }],
    ['w prawo', { x: -0.3, y: 0.2 }, { x: 0.4, y: 0.2 }],
  ])('przeciąganie %s trzyma chwycony punkt pod kursorem', (_, from, to) => {
    for (const distance of [14, 27]) {
      const { anchor, target } = pan(from, to, distance);
      const onScreen = project(anchor, cameraAt(target, distance, bounds, aspect));
      expect(onScreen.x).toBeCloseTo(to.x);
      expect(onScreen.y).toBeCloseTo(to.y);
    }
  });

  it.each([[{ x: -1, y: 0 }], [{ x: 1, y: 0 }], [{ x: 0, y: -1 }], [{ x: 0, y: 1 }]])(
    'krawędź mapy zatrzymuje cel bez zmiany zoomu i kątów (%o)',
    (to) => {
      const distance = gameCamera(bounds).maxDistance;
      const from = { x: -to.x, y: -to.y };
      const { target } = pan(from, to, distance);
      expect(distanceOutside(target, bounds)).toBe(0);
      expect(target).not.toEqual(start);
      expectGameAngles(cameraAt(target, distance, bounds, aspect), target, distance);
    },
  );
});

describe('zoom kółkiem i gładzikiem', () => {
  const zoom = (deltaY: number, deltaMode = 0, ctrlKey = false) =>
    wheelZoom({ deltaY, deltaMode, ctrlKey });

  it.each([
    ['piksele', 100, 0],
    ['wiersze', 3, 1],
    ['strony', 1, 2],
  ])('ząbek kółka to 10%% w każdej jednostce (%s)', (_, deltaY, deltaMode) => {
    expect(zoom(-deltaY, deltaMode)).toBeCloseTo(0.9);
    expect(zoom(deltaY, deltaMode)).toBeCloseTo(1 / 0.9);
  });

  it('dziewięć ząbków oddala od startu do całej mapy startowej', () => {
    const { maxDistance } = gameCamera(mapBounds(START_MAP_SIZE));
    expect(GAME_VIEW.distance * zoom(100) ** 8).toBeLessThan(maxDistance);
    expect(GAME_VIEW.distance * zoom(100) ** 9).toBeGreaterThan(maxDistance);
  });

  it('małe przesunięcia sumują się do tego samego co jedno duże', () => {
    expect(zoom(3)).toBeLessThan(1.004);
    expect(zoom(4) ** 25).toBeCloseTo(zoom(100));
    expect(zoom(0)).toBe(1);
  });

  it('jedno zdarzenie zmienia zoom najwyżej o trzy ząbki', () => {
    for (const deltaMode of [0, 1, 2]) {
      expect(zoom(1e6, deltaMode)).toBeCloseTo(0.9 ** -3);
      expect(zoom(-1e6, deltaMode)).toBeCloseTo(0.9 ** 3);
    }
  });

  it('szczypanie skaluje obraz razem z palcami', () => {
    // Palce rozsunięte dwa razy, w 20 zdarzeniach.
    const deltaY = (-100 * Math.log(2)) / 20;
    expect(zoom(deltaY, 0, true) ** 20).toBeCloseTo(1 / 2);
    expect(zoom(-deltaY, 0, true) ** 20).toBeCloseTo(2);
  });

  it('prawdziwe kółko z Ctrl przybliża tak samo jak bez niego', () => {
    for (const [deltaY, deltaMode] of [
      [100, 0],
      [3, 1],
    ] as const) {
      expect(zoom(deltaY, deltaMode, true)).toBeCloseTo(zoom(deltaY, deltaMode));
    }
  });
});
