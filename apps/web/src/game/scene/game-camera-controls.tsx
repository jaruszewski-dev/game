import { MapControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { type ComponentRef, useCallback, useEffect, useRef } from 'react';
import { clampTarget } from './camera-limits';
import { GAME_VIEW, type GameCamera, groundOffset } from './game-camera';
import type { GroundBounds, GroundPoint } from './grid';

/** Im więcej, tym szybciej widok dogania kursor. */
const FOLLOW_SPEED = 18;
/** Bliżej niż tyle widok staje dokładnie w celu. */
const SNAP_DISTANCE = 0.002;
const LEFT_BUTTON = 1;
/** Krok kółka zmienia odległość o ok. 10%: od startu do całej mapy 24×24 jest ich dziewięć. */
const ZOOM_SPEED = 2;
/** `MapControls` zajmuje się tylko kółkiem. */
const NO_BUTTONS = {};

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
  gameCamera: { minDistance, maxDistance },
  bounds,
  initialTarget,
  smooth,
}: GameCameraControlsProps) {
  const get = useThree((state) => state.get);
  const element = useThree((state) => state.events.connected ?? state.gl.domElement) as HTMLElement;
  const controls = useRef<ComponentRef<typeof MapControls>>(null);
  const drag = useRef<Drag | null>(null);
  const wanted = useRef<GroundPoint | null>(null);
  const moved = useRef(false);

  /** Punkt ziemi pod kursorem względem celu, przy obecnym zoomie. */
  const underCursor = useCallback(
    (cursor: Drag['cursor']) => {
      const { width, height } = get().size;
      return groundOffset(cursor, controls.current?.getDistance() ?? 0, width / height);
    },
    [get],
  );

  /** Przesuwa widok o część drogi do miejsca, w którym chwycony punkt jest pod kursorem. */
  const follow = useCallback(
    (part: number) => {
      if (!controls.current) return;
      // Liczone od nowa, bo kółko mogło zmienić zoom w trakcie przeciągania.
      const offset = drag.current && underCursor(drag.current.cursor);
      if (drag.current && offset) {
        const { anchor } = drag.current;
        wanted.current = clampTarget({ x: anchor.x - offset.x, z: anchor.z - offset.z }, bounds);
      }
      if (!wanted.current) return;

      const { target, object: camera } = controls.current;
      const x = wanted.current.x - target.x;
      const z = wanted.current.z - target.z;
      const snap = part >= 1 || Math.hypot(x, z) < SNAP_DISTANCE;
      if (snap) wanted.current = null;
      const step = snap ? 1 : part;
      // Kamera razem z celem, więc krawędź mapy nie zmienia kąta ani zoomu.
      for (const point of [target, camera.position]) {
        point.x += x * step;
        point.z += z * step;
      }
      controls.current.update();
    },
    [bounds, underCursor],
  );

  useEffect(() => {
    const cursorAt = ({ clientX, clientY }: PointerEvent) => {
      const { left, top, width, height } = element.getBoundingClientRect();
      return {
        x: ((clientX - left) / width) * 2 - 1,
        y: 1 - ((clientY - top) / height) * 2,
      };
    };
    const start = (event: PointerEvent) => {
      if (event.button !== 0 || !event.isPrimary || !controls.current) return;
      const cursor = cursorAt(event);
      const offset = underCursor(cursor);
      if (!offset) return;
      const { x, z } = controls.current.target;
      drag.current = {
        pointerId: event.pointerId,
        anchor: { x: x + offset.x, z: z + offset.z },
        cursor,
      };
    };
    const move = (event: PointerEvent) => {
      if (event.pointerId !== drag.current?.pointerId) return;
      // Puszczenie przycisku poza stroną mogło nam umknąć.
      if (!(event.buttons & LEFT_BUTTON)) {
        drag.current = null;
        return;
      }
      drag.current.cursor = cursorAt(event);
      if (!smooth) follow(1);
    };
    const end = (event: PointerEvent) => {
      if (event.pointerId === drag.current?.pointerId) drag.current = null;
    };

    // Ruch na całym dokumencie, bo kursor może wyjść nad HUD albo poza okno.
    const { ownerDocument } = element;
    element.addEventListener('pointerdown', start);
    ownerDocument.addEventListener('pointermove', move);
    ownerDocument.addEventListener('pointerup', end);
    ownerDocument.addEventListener('pointercancel', end);
    return () => {
      element.removeEventListener('pointerdown', start);
      ownerDocument.removeEventListener('pointermove', move);
      ownerDocument.removeEventListener('pointerup', end);
      ownerDocument.removeEventListener('pointercancel', end);
      drag.current = null;
    };
  }, [element, smooth, follow, underCursor]);

  // Przed klatką, żeby menu i paski przy polach dostały już nowe położenie.
  useFrame((_, delta) => {
    follow(smooth ? 1 - Math.exp(-FOLLOW_SPEED * delta) : 1);
    if (!moved.current || drag.current) return;
    moved.current = false;
    // Pole pod nieruchomym kursorem jest teraz inne, chyba że kursor jest już nad HUD.
    if (element.matches(':hover')) get().events.update?.();
  }, -1);

  const onChange = useCallback(() => {
    // Klik może przyjść przed następną klatką, a promień liczy się z tej macierzy.
    controls.current?.object.updateMatrixWorld();
    moved.current = true;
  }, []);

  return (
    <MapControls
      ref={controls}
      makeDefault
      target={[initialTarget.x, 0, initialTarget.z]}
      onChange={onChange}
      mouseButtons={NO_BUTTONS}
      enablePan={false}
      enableRotate={false}
      enableDamping={false}
      zoomSpeed={ZOOM_SPEED}
      minDistance={minDistance}
      maxDistance={maxDistance}
      minPolarAngle={GAME_VIEW.polarAngle}
      maxPolarAngle={GAME_VIEW.polarAngle}
      minAzimuthAngle={GAME_VIEW.azimuth}
      maxAzimuthAngle={GAME_VIEW.azimuth}
    />
  );
}
