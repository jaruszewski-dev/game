'use client';

import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { SceneFrame } from './scene/scene-frame';

const GameScene = dynamic(() => import('./scene/game-scene'), { ssr: false });

export function GameView() {
  const t = useTranslations('game');

  return (
    <SceneFrame>
      <GameScene label={t('sceneLabel')} />
    </SceneFrame>
  );
}
