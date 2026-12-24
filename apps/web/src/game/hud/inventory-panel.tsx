import { CROPS, type CropId } from '@osada/game-data';
import { useTranslations } from 'next-intl';
import { Panel } from '../../components/ui/panel';
import { useFarm } from '../farm-store';

const CROP_IDS = Object.keys(CROPS) as CropId[];

export function InventoryPanel() {
  const t = useTranslations('hud');

  return (
    <Panel title={t('inventory')} className="pointer-events-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-ink-soft text-xs">
            <th scope="col">
              <span className="sr-only">{t('crop')}</span>
            </th>
            <th scope="col" className="w-18 py-1 text-right font-semibold">
              {t('seeds')}
            </th>
            <th scope="col" className="w-15 py-1 text-right font-semibold">
              {t('products')}
            </th>
          </tr>
        </thead>
        <tbody>
          {CROP_IDS.map((cropId) => (
            <CropRow key={cropId} cropId={cropId} />
          ))}
        </tbody>
      </table>
    </Panel>
  );
}

function CropRow({ cropId }: { cropId: CropId }) {
  const t = useTranslations();
  const seeds = useFarm(({ farm }) => farm?.inventory.seeds[cropId] ?? 0);
  const products = useFarm(({ farm }) => farm?.inventory.products[cropId] ?? 0);

  return (
    <tr className="border-cream-deep border-t">
      <th scope="row" className="py-0.5 text-left font-semibold">
        {t(CROPS[cropId].nameKey)}
      </th>
      <Count value={seeds} />
      <Count value={products} />
    </tr>
  );
}

function Count({ value }: { value: number }) {
  return (
    <td className={`text-right tabular-nums ${value > 0 ? 'font-bold' : 'text-ink-soft'}`}>
      {value}
    </td>
  );
}
