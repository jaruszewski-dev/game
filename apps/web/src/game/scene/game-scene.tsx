'use client';

import { START_MAP, START_MAP_SIZE } from '@osada/game-data';
import { useMediaQuery } from '../../hooks/use-media-query';
import { mapBounds, tileToWorld } from './grid';
import { SceneCanvas } from './scene-canvas';
import { Snowfall } from './snowfall';

const BOUNDS = mapBounds(START_MAP_SIZE);
const START = tileToWorld(START_MAP.start);

export default function GameScene({ label }: { label: string }) {
  const reducedMotion = useMediaQuery('(prefers-reduced-motion: reduce)');

  return (
    <SceneCanvas label={label} bounds={BOUNDS} target={START}>
      <Snowfall animated={!reducedMotion} />
    </SceneCanvas>
  );
}
