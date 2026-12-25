import { saleTotal } from '@osada/game-core';
import { CROPS, type CropId } from '@osada/game-data';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { ErrorMessage } from '../../components/ui/error-message';
import { Icon } from '../../components/ui/icon';
import { LoadingMessage } from '../../components/ui/loading-message';
import { QuantityField } from '../../components/ui/quantity-field';
import { CROP_IDS } from '../crop-ids';
import { formatDuration } from '../duration';
import { type FarmStore, pendingSale, useFarm, validMarket } from '../farm-store';
import { HudWindow } from './hud-window';
import { useKeptFocus } from './use-kept-focus';
import { useMarketQuotes } from './use-market-quotes';

/** Zapłata za `amount` sztuk w tej chwili; `null`, gdy nie znamy ważnych cen. */
function totalFor(state: FarmStore, cropId: CropId, amount: number): number | null {
  const market = validMarket(state);
  if (!state.farm || !market) return null;
  return saleTotal(state.farm, cropId, amount, market.crops[cropId].factor, state.now);
}

export function MarketWindow() {
  const t = useTranslations('market');
  const hasPrices = useFarm(({ market }) => market !== null);
  const { failed, retrying, retry } = useMarketQuotes();

  return (
    <HudWindow id="market" title={t('title')} width="w-180">
      {hasPrices ? (
        <>
          <Countdown />
          <ul className="divide-y-2 divide-cream-deep">
            {CROP_IDS.map((cropId) => (
              <CropRow key={cropId} cropId={cropId} />
            ))}
          </ul>
        </>
      ) : (
        <div className="flex h-80 items-center justify-center">
          {failed ? (
            <QuotesError retrying={retrying} onRetry={retry} />
          ) : (
            <LoadingMessage>{t('loading')}</LoadingMessage>
          )}
        </div>
      )}
      <SaleStatus />
    </HudWindow>
  );
}

function QuotesError({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
  const t = useTranslations('market');
  const box = useKeptFocus<HTMLDivElement>();

  return (
    <div ref={box}>
      <ErrorMessage
        title={t('loadError')}
        action={
          <Button variant="accent" size="sm" disabled={retrying} onClick={onRetry}>
            {t('retry')}
          </Button>
        }
      />
    </div>
  );
}

function Countdown() {
  const t = useTranslations('market');
  const time = useFarm((state) => {
    const market = validMarket(state);
    return market && formatDuration(market.nextChangeAt - state.now);
  });

  return (
    <p className="flex items-center gap-2 pb-2 font-semibold text-sm tabular-nums">
      <Icon name="clock" size={18} />
      {time === null ? t('checkingPrices') : t('nextPrices', { time })}
    </p>
  );
}

/** Zawsze na stronie: czytnik ogłasza tylko zmiany w istniejącym elemencie. */
function SaleStatus() {
  const t = useTranslations();
  const sale = useFarm(({ lastSale }) => lastSale);
  const price = useFarm((state) => state.lastSale && totalFor(state, state.lastSale.cropId, 1));

  return (
    <p role="status" className="flex min-h-11 items-end font-semibold leading-snug">
      {sale &&
        (sale.coins === sale.expectedCoins
          ? t('market.sold', {
              amount: sale.amount,
              crop: t(CROPS[sale.cropId].nameKey),
              coins: sale.coins,
            })
          : [
              t('market.priceChanged', { coins: sale.coins, expected: sale.expectedCoins }),
              price !== null && t('market.priceNow', { price }),
            ]
              .filter(Boolean)
              .join(' '))}
    </p>
  );
}

const TRENDS = {
  up: 'arrowUp',
  down: 'arrowDown',
  same: 'minus',
} as const;

const trendName = (trend: -1 | 0 | 1) => (trend === 0 ? 'same' : trend > 0 ? 'up' : 'down');

function CropRow({ cropId }: { cropId: CropId }) {
  const t = useTranslations();
  const stock = useFarm(({ farm }) => farm?.inventory.products[cropId] ?? 0);
  const price = useFarm((state) => totalFor(state, cropId, 1));
  const trend = useFarm((state) => {
    const market = validMarket(state);
    return market && trendName(market.crops[cropId].trend);
  });

  return (
    <li className="flex h-18 items-center gap-4">
      <div className="w-30 leading-tight">
        <p className="font-bold text-lg">{t(CROPS[cropId].nameKey)}</p>
        <p className="whitespace-nowrap text-ink-soft text-sm tabular-nums">
          {t('market.owned', { count: stock })}
        </p>
      </div>
      <p className="flex w-22 items-center gap-1.5 font-poster text-lg tabular-nums">
        <Icon name="coin" size={24} />
        <span className="sr-only">{t('market.price')}: </span>
        {price ?? '…'}
        {trend && <Icon name={TRENDS[trend]} label={t(`market.trend.${trend}`)} size={16} />}
      </p>
      {stock > 0 ? (
        <SellControls cropId={cropId} stock={stock} />
      ) : (
        <p className="flex-1 text-right font-semibold text-ink-soft text-sm">
          {t('market.nothing')}
        </p>
      )}
    </li>
  );
}

function SellControls({ cropId, stock }: { cropId: CropId; stock: number }) {
  const t = useTranslations('market');
  const tCrop = useTranslations();
  const crop = tCrop(CROPS[cropId].nameKey);
  const [chosen, setChosen] = useState(1);
  const selling = useFarm(({ outbox }) => pendingSale(outbox) !== null);
  const sentAmount = useFarm(({ outbox }) => {
    const sale = pendingSale(outbox);
    return sale?.cropId === cropId ? sale.amount : null;
  });
  const retrying = useFarm(({ connection }) => connection === 'retrying');
  const submit = useFarm((state) => state.submit);
  // Zapas mógł zmaleć w innej karcie.
  const amount = Math.min(sentAmount ?? chosen, stock);
  const total = useFarm((state) => totalFor(state, cropId, amount));
  const disabled = selling || retrying || total === null;
  const box = useKeptFocus<HTMLDivElement>();

  return (
    <div ref={box} className="flex flex-1 items-end gap-4">
      <div className="flex-1">
        <QuantityField
          label={t.rich('amount', {
            crop,
            hidden: (text) => <span className="sr-only">{text}</span>,
          })}
          value={amount}
          max={stock}
          onChange={setChosen}
          decreaseLabel={t('less', { crop })}
          increaseLabel={t('more', { crop })}
          maxLabel={t('max')}
          disabled={disabled}
        />
      </div>
      <Button
        size="sm"
        className="w-36 whitespace-nowrap"
        disabled={disabled}
        aria-label={total === null ? t('sellCrop', { crop }) : t('sellCropFor', { crop, total })}
        onClick={() => {
          if (submit({ type: 'sell', cropId, amount })) setChosen(1);
        }}
      >
        {total === null
          ? t('sell')
          : t.rich('sellFor', { total, line: (text) => <span className="block">{text}</span> })}
      </Button>
    </div>
  );
}
