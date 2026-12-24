import { type FarmState, queueSchedule } from '@osada/game-core';
import { useLocale, useTranslations } from 'next-intl';
import { useRef } from 'react';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icon';
import { Panel } from '../../components/ui/panel';
import { actionNameKey, actionObjectKey } from '../action-name';
import { formatDuration } from '../duration';
import { type FarmStore, useFarm } from '../farm-store';

/** Po anulowaniu pod kursor wjeżdża następna czynność; drugi klik nie może jej zabrać. */
const CANCEL_PAUSE_MS = 500;

export function QueuePanel() {
  const t = useTranslations('hud');
  const queueLimit = useFarm(({ farm }) => farm?.queueLimit ?? 0);
  const submit = useFarm((state) => state.submit);
  const panel = useRef<HTMLElement>(null);
  const cancelledAt = useRef(Number.NEGATIVE_INFINITY);

  const cancel = (actionId: number) => {
    if (performance.now() - cancelledAt.current < CANCEL_PAUSE_MS) return;
    if (!submit({ type: 'cancelAction', actionId })) return;
    cancelledAt.current = performance.now();
    // Przycisk należy już do następnej czynności albo zniknął.
    panel.current?.focus({ preventScroll: true });
  };

  return (
    <Panel ref={panel} tabIndex={-1} title={t('queue')} className="pointer-events-auto">
      <ol className="divide-y-2 divide-cream-deep">
        {Array.from({ length: queueLimit }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: miejsce w kolejce to jego pozycja
          <QueueSlot key={index} index={index} onCancel={cancel} />
        ))}
      </ol>
    </Panel>
  );
}

const actionAt = (farm: FarmState | null, index: number) => farm?.queue.actions[index];

/** Trwająca: ile do końca. Czekająca: ile do początku. */
function slotTime({ farm, now }: FarmStore, index: number): string | null {
  const times = farm && queueSchedule(farm)[index];
  if (!times) return null;
  return formatDuration((index === 0 ? times.finishesAt : times.startsAt) - now);
}

type QueueSlotProps = { index: number; onCancel: (actionId: number) => void };

function QueueSlot({ index, onCancel }: QueueSlotProps) {
  const t = useTranslations();
  const locale = useLocale();
  // Same napisy i liczby: miejsce, w którym nic się nie zmieniło, nie renderuje się co sekundę.
  const actionId = useFarm(({ farm }) => actionAt(farm, index)?.id);
  const nameKey = useFarm(({ farm }) => {
    const action = actionAt(farm, index);
    return action && actionNameKey(action.command);
  });
  const objectKey = useFarm(({ farm }) => {
    const action = actionAt(farm, index);
    return farm && action ? actionObjectKey(farm, action.command) : null;
  });
  const time = useFarm((state) => slotTime(state, index));
  const retrying = useFarm(({ connection }) => connection === 'retrying');

  if (actionId === undefined || !nameKey || time === null) {
    return <li className="flex h-17 items-center text-ink-soft text-sm">{t('hud.emptySlot')}</li>;
  }

  const name = t(nameKey);
  const object = objectKey && t(objectKey);
  return (
    <li className="flex h-17 items-center justify-between gap-2">
      <div className="text-sm leading-tight">
        <p className="font-bold">{name}</p>
        {object && <p>{object}</p>}
        <p className="mt-0.5 flex items-center gap-1 tabular-nums">
          <Icon name="clock" size={16} />
          {index === 0 ? time : t('hud.startsIn', { time })}
        </p>
      </div>
      <Button
        variant="secondary"
        size="sm"
        icon="close"
        disabled={retrying}
        aria-label={t('hud.cancel', {
          name: object ? `${name}, ${object.toLocaleLowerCase(locale)}` : name,
        })}
        onClick={() => onCancel(actionId)}
      />
    </li>
  );
}
