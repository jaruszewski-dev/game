import type { TilePosition } from '@osada/game-data';
import { useMemo } from 'react';
import { hasBed, useFarm } from '../farm-store';
import { MAP_MODELS, mapInstances } from '../map-instances';
import { ModelInstances, type Placement } from '../models/model-instances';
import type { GroundBounds } from './grid';
import { PALETTE } from './palette';
import { TileHighlight } from './tile-highlight';

const NOWHERE: readonly Placement[] = [];

/**
 * Obiekty z farmy. Każdy model jest zamontowany od początku, nawet bez egzemplarzy: nowy etap
 * uprawy nie czeka wtedy na wczytanie i nie chowa na chwilę całej mapy.
 */
export function FarmObjects() {
  const objects = useFarm(({ farm }) => farm?.objects);
  const now = useFarm((state) => state.now);
  const instances = useMemo(() => mapInstances(objects ?? [], now), [objects, now]);

  return MAP_MODELS.map(({ key, id, variant }) => (
    <ModelInstances
      key={key}
      id={id}
      variant={variant}
      placements={instances.get(key) ?? NOWHERE}
    />
  ));
}

type TileHighlightsProps = { hovered: TilePosition | null; bounds: GroundBounds };

export function TileHighlights({ hovered, bounds }: TileHighlightsProps) {
  const selected = useFarm(({ selectedTile }) => selectedTile);
  const objects = useFarm(({ farm }) => farm?.objects);
  const hoveredOther =
    hovered && !(hovered.x === selected?.x && hovered.y === selected.y) ? hovered : null;

  return (
    <>
      {hoveredOther && (
        <TileHighlight
          tile={hoveredOther}
          bounds={bounds}
          onBed={hasBed(objects, hoveredOther)}
          color={PALETTE.tileHover}
          width={0.09}
        />
      )}
      {selected && (
        <TileHighlight
          tile={selected}
          bounds={bounds}
          onBed={hasBed(objects, selected)}
          color={PALETTE.tileSelected}
          width={0.13}
        />
      )}
    </>
  );
}
