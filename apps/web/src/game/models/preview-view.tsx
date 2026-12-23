'use client';

import { OBSTACLES } from '@osada/game-data';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { SceneFrame } from '../scene/scene-frame';
import type { ModelId } from './models';

const PreviewScene = dynamic(() => import('./preview-scene'), { ssr: false });

const MODEL_IDS = Object.keys(OBSTACLES) as ModelId[];

export function PreviewView() {
  const t = useTranslations();
  const rows = MODEL_IDS.map((id) => ({ id, name: t(OBSTACLES[id].nameKey) }));

  return (
    <SceneFrame>
      <PreviewScene label={t('modelPreview.sceneLabel')} rows={rows} />
    </SceneFrame>
  );
}
