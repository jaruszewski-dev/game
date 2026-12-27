import { CROPS, type CropId } from '@osada/game-data';
import { useTranslations } from 'next-intl';
import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icon';
import { CROP_IDS } from '../crop-ids';
import { useFarm } from '../farm-store';
import { buyError } from '../seed-offer';
import { HudWindow } from './hud-window';

export function ShopWindow() {
  const t = useTranslations();
  const [bought, setBought] = useState<CropId | null>(null);
  const count = useFarm(({ farm }) => (bought && farm?.inventory.seeds[bought]) ?? 0);
  const noRoom = useFarm(({ farm, now }) => {
    const errors = farm ? CROP_IDS.map((cropId) => buyError(farm, now, cropId)) : [];
    if (!errors.includes('inventoryFull')) return null;
    return errors.includes(null) ? 'shop.someFull' : 'errors.inventoryFull';
  });

  return (
    <HudWindow id="shop" title={t('shop.title')}>
      <ul className="divide-y-2 divide-cream-deep">
        {CROP_IDS.map((cropId) => (
          <SeedRow key={cropId} cropId={cropId} onBought={setBought} />
        ))}
      </ul>
      {/* Oba zawsze na stronie: czytnik ogłasza tylko zmiany w istniejącym elemencie. */}
      <p aria-live="polite" className="font-semibold text-red text-sm not-empty:mt-3">
        {noRoom && t(noRoom)}
      </p>
      <p role="status" className="sr-only">
        {bought && t('shop.nowOwned', { crop: t(CROPS[bought].nameKey), count })}
      </p>
    </HudWindow>
  );
}

type SeedRowProps = { cropId: CropId; onBought: (cropId: CropId) => void };

function SeedRow({ cropId, onBought }: SeedRowProps) {
  const t = useTranslations();
  const { nameKey, seedPrice, unlockLevel } = CROPS[cropId];
  const owned = useFarm(({ farm }) => farm?.inventory.seeds[cropId] ?? 0);
  const error = useFarm(({ farm, now }) => farm && buyError(farm, now, cropId));
  const retrying = useFarm(({ connection }) => connection === 'retrying');
  const submit = useFarm((state) => state.submit);
  const locked = error === 'levelTooLow';
  const disabled = retrying || error !== null;
  const button = useRef<HTMLButtonElement>(null);

  // Nieaktywny przycisk gubi fokus, więc przejmuje go okno.
  useLayoutEffect(() => {
    if (disabled && button.current && button.current === document.activeElement) {
      button.current.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
    }
  }, [disabled]);

  return (
    <li className="flex h-18 items-center gap-4">
      <span className={`rounded-lg bg-steel p-1.5 ${locked ? 'opacity-50' : ''}`}>
        <Icon name="seeds" size={34} />
      </span>
      <div className="flex-1 leading-tight">
        <p className="font-bold text-lg">{t(nameKey)}</p>
        <p className="text-ink-soft text-sm tabular-nums">{t('shop.owned', { count: owned })}</p>
      </div>
      <p
        className={`flex w-16 items-center gap-1.5 font-poster text-lg tabular-nums ${error === 'notEnoughCoins' ? 'text-red' : ''}`}
      >
        <Icon name="coin" size={24} />
        <span className="sr-only">{t('shop.price')}: </span>
        {seedPrice}
      </p>
      <div className="flex w-40 justify-end">
        {locked ? (
          <p className="flex items-center gap-2 font-semibold text-ink-soft text-sm">
            <Icon name="lock" size={18} />
            {t('shop.fromLevel', { level: unlockLevel })}
          </p>
        ) : (
          <Button
            ref={button}
            disabled={disabled}
            aria-label={t('shop.buyCrop', { crop: t(nameKey) })}
            onClick={() => {
              if (submit({ type: 'buySeeds', cropId })) onBought(cropId);
            }}
          >
            {t('shop.buy')}
          </Button>
        )}
      </div>
    </li>
  );
}
