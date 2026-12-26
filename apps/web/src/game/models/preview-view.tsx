'use client';

import { CROPS, OBSTACLES, type ObstacleId } from '@osada/game-data';
import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { CROP_IDS } from '../crop-ids';
import type { CameraView } from '../scene/camera-limits';
import { SceneFrame } from '../scene/scene-frame';
import { CROP_STAGES } from './crops';
import {
  cropModelId,
  HOMESTEAD_MODEL_IDS,
  MODELS,
  type ModelId,
  SETTLEMENT_MODEL_IDS,
} from './models';
import type { PreviewRow } from './preview-scene';
import type { PreviewSet } from './preview-sets';

const PreviewScene = dynamic(() => import('./preview-scene'), { ssr: false });

const OBSTACLE_IDS = Object.keys(OBSTACLES) as ObstacleId[];

/** Domyślne odstępy starczają na modele wielkości kafelka. */
const SPACING: Partial<Record<PreviewSet, { x: number; z: number }>> = {
  settlement: { x: 4.2, z: 3.8 },
  homestead: { x: 2.8, z: 4 },
};

/** Domek i pickup oglądamy z tej samej strony co w grze, bo na wprost domek zasłania pickup. */
const VIEW: Partial<Record<PreviewSet, CameraView>> = {
  homestead: { distance: 11, polarAngle: (48 * Math.PI) / 180, azimuth: -Math.PI / 4 },
};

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
    settlement: () =>
      SETTLEMENT_MODEL_IDS.map((id) => ({
        name: t(`modelPreview.settlement.${id}`),
        cells: variantsOf(id).map((variant) => ({
          caption: String(variant + 1),
          models: [{ id, variant }],
        })),
      })),
    homestead: () =>
      HOMESTEAD_MODEL_IDS.map((id) => ({
        name: t(`modelPreview.homestead.${id}`),
        cells: variantsOf(id).map((variant) => ({
          caption: String(variant + 1),
          models: [{ id, variant }],
        })),
      })),
  };

  return (
    <SceneFrame>
      {/* Klucz: kamera ustawia się tylko przy tworzeniu sceny. */}
      <PreviewScene
        key={set}
        label={t(`modelPreview.sceneLabels.${set}`)}
        rows={rows[set]()}
        spacing={SPACING[set]}
        view={VIEW[set]}
      />
    </SceneFrame>
  );
}
