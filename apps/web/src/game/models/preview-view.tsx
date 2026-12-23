'use client';

import { CROPS, type CropId, OBSTACLES, type ObstacleId } from '@osada/game-data';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { SceneFrame } from '../scene/scene-frame';
import { CROP_STAGES } from './crops';
import { cropModelId, MODELS, type ModelId } from './models';
import type { PreviewRow } from './preview-scene';
import type { PreviewSet } from './preview-sets';

const PreviewScene = dynamic(() => import('./preview-scene'), { ssr: false });

const OBSTACLE_IDS = Object.keys(OBSTACLES) as ObstacleId[];
const CROP_IDS = Object.keys(CROPS) as CropId[];

const variantsOf = (id: ModelId) => Array.from({ length: MODELS[id].variants }, (_, i) => i);

export function PreviewView({ set }: { set: PreviewSet }) {
  const t = useTranslations();

  const rows: Record<PreviewSet, () => PreviewRow[]> = {
    vegetation: () =>
      OBSTACLE_IDS.map((id) => ({
        name: t(OBSTACLES[id].nameKey),
        cells: variantsOf(id).map((variant) => ({
          caption: String(variant + 1),
          models: [{ id, variant }],
        })),
      })),
    crops: () => [
      {
        name: t('modelPreview.bed'),
        cells: variantsOf('bed').map((variant) => ({
          caption: String(variant + 1),
          models: [{ id: 'bed', variant }],
        })),
      },
      ...CROP_IDS.map((cropId) => ({
        name: t(CROPS[cropId].nameKey),
        cells: CROP_STAGES.flatMap((stage) => {
          const id = cropModelId(cropId, stage);
          return variantsOf(id).map((variant) => ({
            caption: `${t(`modelPreview.stages.${stage}`)} ${variant + 1}`,
            models: [
              { id: 'bed' as const, variant },
              { id, variant },
            ],
          }));
        }),
      })),
    ],
  };

  return (
    <SceneFrame>
      {/* Klucz: kamera ustawia się tylko przy tworzeniu sceny. */}
      <PreviewScene key={set} label={t(`modelPreview.sceneLabels.${set}`)} rows={rows[set]()} />
    </SceneFrame>
  );
}
