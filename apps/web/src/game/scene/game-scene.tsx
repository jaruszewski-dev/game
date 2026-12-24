'use client';

import { START_MAP, START_MAP_SIZE, type TilePosition } from '@osada/game-data';
import { useFrame } from '@react-three/fiber';
import { Suspense, useEffect, useRef, useState } from 'react';
import { useMediaQuery } from '../../hooks/use-media-query';
import type { Appearance } from '../character/appearance';
import { hasBed, useFarmStore } from '../farm-store';
import { FarmObjects, PlayerCharacter, TileHighlights } from './farm-map';
import { mapBounds, tileToWorld } from './grid';
import { SceneCanvas } from './scene-canvas';
import { Snowfall } from './snowfall';
import { TestHook } from './test-hook';
import { createTilePointer } from './tile-pointer';

const BOUNDS = mapBounds(START_MAP_SIZE);
const START = tileToWorld(START_MAP.start);

type GameSceneProps = {
  label: string;
  appearance: Appearance;
  testHook: boolean;
  /** `true`, gdy mapa jest już narysowana, `false`, gdy scena znika. */
  onDrawnChange: (drawn: boolean) => void;
};

export default function GameScene({ label, appearance, testHook, onDrawnChange }: GameSceneProps) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
  const store = useFarmStore();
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
    <SceneCanvas label={label} bounds={BOUNDS} target={START} groundHandlers={groundHandlers}>
      <Suspense fallback={null}>
        <FarmObjects />
        <PlayerCharacter appearance={appearance} bounds={BOUNDS} />
        <DrawnSignal onDrawnChange={onDrawnChange} />
        {testHook && <TestHook bounds={BOUNDS} />}
      </Suspense>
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
