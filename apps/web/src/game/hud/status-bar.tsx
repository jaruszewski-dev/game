import { levelProgress, nextEnergyAt } from '@osada/game-core';
import { ENERGY } from '@osada/game-data';
import { useTranslations } from 'next-intl';
import { Counter } from '../../components/ui/counter';
import { ProgressBar } from '../../components/ui/progress-bar';
import { formatDuration } from '../duration';
import { type FarmStore, useFarm } from '../farm-store';

/** Energia, monety i poziom. Stałe szerokości, żeby odliczanie niczego nie przesuwało. */
export function StatusBar() {
  return (
    <div className="absolute inset-x-0 top-3 flex items-start justify-center gap-3">
      <div className="pointer-events-auto grid w-60">
        <EnergyCounter />
      </div>
      <div className="pointer-events-auto grid min-w-36">
        <CoinCounter />
      </div>
      <div className="pointer-events-auto w-72">
        <LevelBar />
      </div>
    </div>
  );
}

function energyCountdown({ farm, now }: FarmStore): string | null {
  const next = farm && nextEnergyAt(farm.energy);
  return next === null ? null : formatDuration(next - now);
}

function EnergyCounter() {
  const t = useTranslations('hud');
  const value = useFarm(({ farm }) => farm?.energy.value ?? 0);
  const time = useFarm(energyCountdown);

  return (
    <Counter
      icon="energy"
      label={time === null ? t('energy') : t('energyIn', { time })}
      value={value}
      max={ENERGY.max}
    />
  );
}

function CoinCounter() {
  const t = useTranslations('hud');
  const coins = useFarm(({ farm }) => farm?.coins ?? 0);
  return <Counter icon="coin" label={t('coins')} value={coins} />;
}

function LevelBar() {
  const t = useTranslations('hud');
  const xp = useFarm(({ farm }) => farm?.xp ?? 0);
  const { level, from, to } = levelProgress(xp);
  const last = to === null;

  return (
    <ProgressBar
      floating
      label={t('level', { level })}
      value={last ? 1 : xp - from}
      max={last ? 1 : to - from}
      valueText={last ? t('xp', { xp }) : t('xpTo', { xp, next: to })}
    />
  );
}
