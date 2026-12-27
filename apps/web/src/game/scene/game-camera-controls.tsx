import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { cameraPosition, clampTarget } from './camera-limits';
import {
  GAME_VIEW,
  type GameCamera,
  gameCameraLimits,
  groundOffset,
  wheelZoom,
} from './game-camera';
import type { GroundBounds, GroundPoint } from './grid';
import { createMapCursor } from './map-cursor';

/** Im więcej, tym szybciej widok dogania kursor. */
const FOLLOW_SPEED = 18;
/** Bliżej niż tyle widok staje dokładnie w celu. */
const SNAP_DISTANCE = 0.002;
const LEFT_BUTTON = 1;

type Drag = {
  pointerId: number;
  /** Chwycony punkt ziemi. */
  anchor: GroundPoint;
  /** Kursor w układzie `groundOffset`. */
  cursor: { x: number; y: number };
};

type GameCameraControlsProps = {
  gameCamera: GameCamera;
  bounds: GroundBounds;
  initialTarget: GroundPoint;
  smooth: boolean;
};

/** Lewy przycisk przesuwa ziemię za kursorem, kółko przybliża. Obrotu i pochylania nie ma. */
export function GameCameraControls({
  gameCamera,
  bounds,
  initialTarget,
  smooth,
}: GameCameraControlsProps) {
  const get = useThree((state) => state.get);
  const element = useThree((state) => state.events.connected ?? state.gl.domElement) as HTMLElement;
  const view = useRef({ target: initialTarget, distance: GAME_VIEW.distance });
  const drag = useRef<Drag | null>(null);
  const wanted = useRef<GroundPoint | null>(null);
  const moved = useRef(false);

  /** Ustawia kamerę według `view`. */
  const placeCamera = useCallback(() => {
    const { target, distance } = view.current;
    const { camera } = get();
    camera.position.set(
      ...cameraPosition(target, { ...GAME_VIEW, distance }, gameCameraLimits(gameCamera)),
    );
    // Klik może przyjść przed następną klatką, a promień liczy się z tej macierzy.
    camera.updateMatrixWorld();
    moved.current = true;
  }, [get, gameCamera]);

  // Kierunek ustawiamy raz: potem kamera zmienia już tylko położenie.
  useLayoutEffect(() => {
    placeCamera();
    const { target } = view.current;
    const { camera } = get();
    camera.lookAt(target.x, 0, target.z);
    camera.updateMatrixWorld();
  }, [get, placeCamera]);

  /** Punkt ziemi pod kursorem względem celu, przy obecnym zoomie. */
  const underCursor = useCallback(
    (cursor: Drag['cursor']) => {
      const { width, height } = get().size;
      return groundOffset(cursor, view.current.distance, width / height);
    },
    [get],
  );

  /** Przesuwa widok o część drogi do miejsca, w którym chwycony punkt jest pod kursorem. */
  const follow = useCallback(
    (part: number) => {
      // Liczone od nowa, bo kółko mogło zmienić zoom w trakcie przeciągania.
      const offset = drag.current && underCursor(drag.current.cursor);
      if (drag.current && offset) {
        const { anchor } = drag.current;
        wanted.current = clampTarget({ x: anchor.x - offset.x, z: anchor.z - offset.z }, bounds);
      }
      if (!wanted.current) return;

      const { target } = view.current;
      const x = wanted.current.x - target.x;
      const z = wanted.current.z - target.z;
      const snap = part >= 1 || Math.hypot(x, z) < SNAP_DISTANCE;
      view.current.target = snap
        ? wanted.current
        : { x: target.x + x * part, z: target.z + z * part };
      if (snap) wanted.current = null;
      if (x !== 0 || z !== 0) placeCamera();
    },
    [bounds, underCursor, placeCamera],
  );

  useEffect(() => {
    const { ownerDocument } = element;
    // Atrybut zamiast stanu Reacta: zmiana kursora nie renderuje sceny.
    const { dataset } = ownerDocument.documentElement;
    const mapCursor = createMapCursor((frame) => {
      if (frame) dataset.mapCursor = frame;
      else delete dataset.mapCursor;
    }, smooth);

    const cursorAt = ({ clientX, clientY }: PointerEvent) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return {
        x: ((clientX - left) / width) * 2 - 1,
        y: 1 - ((clientY - top) / height) * 2,
      };
    };
    const start = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
      const cursor = cursorAt(event);
      const offset = underCursor(cursor);
      if (!offset) return;
      const { x, z } = view.current.target;
      drag.current = {
        pointerId: event.pointerId,
        anchor: { x: x + offset.x, z: z + offset.z },
        cursor,
      };
      mapCursor.press({ x: event.clientX, y: event.clientY });
    };
    const release = () => {
      drag.current = null;
      mapCursor.release();
    };
    const reset = () => {
      drag.current = null;
      mapCursor.reset();
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== drag.current?.pointerId) return;
      // Puszczenie przycisku poza stroną mogło nam umknąć.
      if (!(event.buttons & LEFT_BUTTON)) {
        release();
        return;
      }
      drag.current.cursor = cursorAt(event);
      mapCursor.move({ x: event.clientX, y: event.clientY });
      if (!smooth) follow(1);
    };
    const end = (event: PointerEvent) => {
      if (event.pointerId === drag.current?.pointerId) release();
    };
    const cancel = (event: PointerEvent) => {
      if (event.pointerId === drag.current?.pointerId) reset();
    };

    const zoom = (event: WheelEvent) => {
      event.preventDefault();
      const { minDistance, maxDistance } = gameCamera;
      const distance = view.current.distance * wheelZoom(event);
      view.current.distance = Math.min(Math.max(distance, minDistance), maxDistance);
      placeCamera();
    };
    /** Szczypanie nad HUD nie może powiększyć strony. */
    const keepPageZoom = (event: WheelEvent) => {
      if (event.ctrlKey) event.preventDefault();
    };
    const preventDefault = (event: Event) => event.preventDefault();

    // Ruch na całym dokumencie, bo kursor może wyjść nad HUD albo poza okno.
    element.addEventListener('pointerdown', start);
    element.addEventListener('wheel', zoom, { passive: false });
    element.addEventListener('contextmenu', preventDefault);
    ownerDocument.addEventListener('wheel', keepPageZoom, { passive: false });
    ownerDocument.addEventListener('pointermove', move);
    ownerDocument.addEventListener('pointerup', end);
    ownerDocument.addEventListener('pointercancel', cancel);
    return () => {
      element.removeEventListener('pointerdown', start);
      element.removeEventListener('wheel', zoom);
      element.removeEventListener('contextmenu', preventDefault);
      ownerDocument.removeEventListener('wheel', keepPageZoom);
      ownerDocument.removeEventListener('pointermove', move);
      ownerDocument.removeEventListener('pointerup', end);
      ownerDocument.removeEventListener('pointercancel', cancel);
      reset();
    };
  }, [element, gameCamera, smooth, follow, underCursor, placeCamera]);

  // Przed klatką, żeby menu i paski przy polach dostały już nowe położenie.
  useFrame((_, delta) => {
    follow(smooth ? 1 - Math.exp(-FOLLOW_SPEED * delta) : 1);
    if (!moved.current || drag.current) return;
    moved.current = false;
    // Pole pod nieruchomym kursorem jest teraz inne, chyba że kursor jest już nad HUD.
    if (element.matches(':hover')) get().events.update?.();
  }, -1);

  return null;
}
