'use client';

import { START_MAP, START_MAP_SIZE, type TilePosition } from '@osada/game-data';
import { useFrame } from '@react-three/fiber';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useMediaQuery } from '../../hooks/use-media-query';
import type { Appearance } from '../character/appearance';
import { hasBed, useFarm, useFarmStore } from '../farm-store';
import type { ScreenAnchors } from '../screen-anchors';
import type { WorkSound } from '../sound/sound-ids';
import { FarmObjects, TileHighlights } from './farm-map';
import { GAME_VIEW, gameCamera } from './game-camera';
import { mapBounds, tileToWorld } from './grid';
import { MapBuildings } from './map-buildings';
import { SceneCanvas } from './scene-canvas';
import { ScreenAnchorSource } from './screen-anchor-source';
import { Snowfall } from './snowfall';
import { TestHook } from './test-hook';
import { createTilePointer } from './tile-pointer';
import { type CharacterStatus, WorkerCharacter } from './worker-character';

const BOUNDS = mapBounds(START_MAP_SIZE);
const GAME_CAMERA = gameCamera(BOUNDS);
const START = tileToWorld(START_MAP.start);

type GameSceneProps = {
  label: string;
  appearance: Appearance;
  /** Dla menu i pasków nad mapą. */
  anchors: ScreenAnchors;
  testHook: boolean;
  onWorkBeat: (sound: WorkSound) => void;
  /** `true`, gdy mapa jest już narysowana, `false`, gdy scena znika. */
  onDrawnChange: (drawn: boolean) => void;
};

export default function GameScene({
  label,
  appearance,
  anchors,
  testHook,
  onWorkBeat,
  onDrawnChange,
}: GameSceneProps) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const store = useFarmStore();
  const farmId = useFarm((state) => state.farmId);
  const characterStatus = useRef<CharacterStatus>(null);
  const [hovered, setHovered] = useState<TilePosition | null>(null);
  const [groundHandlers] = useState(() =>
    createTilePointer({
      unlockedAreas: () => store.getState().farm?.unlockedAreas ?? [],
      hasBed: (tile) => hasBed(store.getState().farm?.objects, tile),
      onHover: setHovered,
      onSelect: store.getState().selectTile,
    }),
  );

  return (
    <SceneCanvas
      label={label}
      bounds={BOUNDS}
      target={START}
      view={GAME_VIEW}
      gameCamera={GAME_CAMERA}
      groundHandlers={groundHandlers}
    >
      <Suspense fallback={null}>
        <FarmObjects />
        <MapBuildings animated={!reducedMotion} />
        {/* Klucz: postać innego konta zaczyna od swojego miejsca, a nie od cudzego. */}
        <WorkerCharacter
          key={farmId}
          appearance={appearance}
          bounds={BOUNDS}
          statusRef={characterStatus}
          onWorkBeat={onWorkBeat}
        />
        <DrawnSignal onDrawnChange={onDrawnChange} />
        {testHook && <TestHook bounds={BOUNDS} characterStatus={characterStatus} />}
      </Suspense>
      <ScreenAnchorSource anchors={anchors} />
      <TileHighlights hovered={hovered} bounds={BOUNDS} />
      <Snowfall animated={!reducedMotion} />
    </SceneCanvas>
  );
}

/** Suspense pokazuje go razem z modelami, a druga klatka znaczy, że pierwsza jest narysowana. */
function DrawnSignal({ onDrawnChange }: Pick<GameSceneProps, 'onDrawnChange'>) {
  const frames = useRef(0);

  useFrame(() => {
    frames.current += 1;
    if (frames.current === 2) onDrawnChange(true);
  });
  useEffect(() => () => onDrawnChange(false), [onDrawnChange]);

  return null;
}
