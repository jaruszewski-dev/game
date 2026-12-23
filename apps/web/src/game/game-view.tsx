'use client';

import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useMediaQuery } from '../hooks/use-media-query';
import { PALETTE } from './scene/palette';

const GameScene = dynamic(() => import('./scene/game-scene'), { ssr: false });

/** Poniżej progu z `MinWidthGate` scena w ogóle nie powstaje, zamiast działać w ukryciu. */
export function GameView() {
  const t = useTranslations('game');
  const wideEnough = useMediaQuery('(min-width: 1280px)');

  return (
    <div className="fixed inset-0" style={{ backgroundColor: PALETTE.skyHorizon }}>
      {wideEnough && <GameScene label={t('sceneLabel')} />}
    </div>
  );
}
