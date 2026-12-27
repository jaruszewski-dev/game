import { type FarmState, isUnlocked } from '@osada/game-core';
import { buildingAt, type TilePosition } from '@osada/game-data';
import type { EventHandlers, ThreeEvent } from '@react-three/fiber';
import { BED_SOIL_HEIGHT } from '../models/bed';
import { worldToTile } from './grid';

/** O tyle px może drgnąć ręka przy kliknięciu; dalej to już przesuwanie kamery. */
export const DRAG_THRESHOLD = 4;

export type GroundHandlers = Required<
  Pick<EventHandlers, 'onPointerDown' | 'onPointerMove' | 'onPointerOut' | 'onClick'>
>;

type TilePointerOptions = {
  unlockedAreas: () => FarmState['unlockedAreas'];
  /** Grządka jest wysoka, więc przy niskiej kamerze zasłania pole za sobą. */
  hasBed?: (tile: TilePosition) => boolean;
  /** Tylko gdy pole pod kursorem się zmienia. */
  onHover: (tile: TilePosition | null) => void;
  /** `null` po kliknięciu poza mapą. */
  onSelect: (tile: TilePosition | null) => void;
};

/** Od wierzchu do ziemi, gęsto na tyle, żeby promień nie przeskoczył grządki. */
const BED_SAMPLES = [1, 0.75, 0.5, 0.25].map((part) => part * BED_SOIL_HEIGHT);

/**
 * Obsługa myszy na terenie. Modele jej nie mają, więc promień trafia w ziemię pod nimi. Domek
 * i pickup zatrzymują go same (`MapBuildings`), a tu zostaje widoczna ziemia na ich polach.
 */
export function createTilePointer({
  unlockedAreas,
  hasBed,
  onHover,
  onSelect,
}: TilePointerOptions): GroundHandlers {
  let hovered: TilePosition | null = null;
  let pressed: { x: number; y: number } | null = null;
  let dragged = false;

  /** Pierwsza grządka na drodze promienia, zanim trafi w ziemię. */
  const bedOnTheWay = ({ point, ray }: ThreeEvent<MouseEvent>): TilePosition | undefined => {
    if (!hasBed) return undefined;
    const { x, y, z } = ray.direction;
    return BED_SAMPLES.map((height) => {
      const back = (height - point.y) / y;
      return worldToTile({ x: point.x + x * back, z: point.z + z * back });
    }).find(hasBed);
  };

  const tileUnder = (event: ThreeEvent<MouseEvent>): TilePosition | null => {
    const tile = bedOnTheWay(event) ?? worldToTile(event.point);
    return isUnlocked(unlockedAreas(), tile) ? tile : null;
  };

  const hover = (tile: TilePosition | null) => {
    if (tile?.x === hovered?.x && tile?.y === hovered?.y) return;
    hovered = tile;
    onHover(tile);
  };

  const movedTooFar = ({ nativeEvent: { clientX, clientY } }: ThreeEvent<MouseEvent>) =>
    pressed !== null && Math.hypot(clientX - pressed.x, clientY - pressed.y) > DRAG_THRESHOLD;

  return {
    onPointerDown({ nativeEvent: { clientX, clientY } }: ThreeEvent<PointerEvent>) {
      pressed = { x: clientX, y: clientY };
      dragged = false;
    },
    onPointerMove(event: ThreeEvent<PointerEvent>) {
      if (event.nativeEvent.buttons === 0) {
        const tile = tileUnder(event);
        hover(tile && !buildingAt(tile) ? tile : null);
        return;
      }
      // Raz przeciągnięte zostaje przeciągnięte, także po powrocie w miejsce naciśnięcia.
      if (!pressed || movedTooFar(event)) dragged = true;
      if (dragged) hover(null);
    },
    /** Zejście na niebo z wciśniętym przyciskiem: dalszego ruchu teren już nie zobaczy. */
    onPointerOut() {
      dragged = true;
      hover(null);
    },
    /** `delta` z r3f to odległość od naciśnięcia do puszczenia, nawet bez zdarzeń ruchu. */
    onClick(event: ThreeEvent<MouseEvent>) {
      if (dragged || event.delta > DRAG_THRESHOLD || movedTooFar(event)) return;
      const tile = tileUnder(event);
      if (tile && buildingAt(tile)) return;
      onSelect(tile);
    },
  };
}
