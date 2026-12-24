import type { TilePosition } from '@osada/game-data';
import { START_MAP } from '@osada/game-data';
import { useMemo } from 'react';
import type { Appearance } from '../character/appearance';
import { Character } from '../character/character';
import { hasBed, useFarm } from '../farm-store';
import { MAP_MODELS, mapInstances } from '../map-instances';
import { ModelInstances, type Placement } from '../models/model-instances';
import { DEFAULT_VIEW } from './camera-limits';
import { type GroundBounds, tileToWorld } from './grid';
import { PALETTE } from './palette';
import { terrainHeight } from './terrain';
import { TileHighlight } from './tile-highlight';

const NOWHERE: readonly Placement[] = [];
const START = tileToWorld(START_MAP.start);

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

type PlayerCharacterProps = { appearance: Appearance; bounds: GroundBounds };

/** Na polu startowym, twarzą do kamery z początku gry. */
export function PlayerCharacter({ appearance, bounds }: PlayerCharacterProps) {
  return (
    <group position={[START.x, terrainHeight(START.x, START.z, bounds), START.z]}>
      <Character appearance={appearance} facing={DEFAULT_VIEW.azimuth} />
    </group>
  );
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
