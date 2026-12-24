import { type FarmState, queueSchedule } from '@osada/game-core';
import { useLocale, useTranslations } from 'next-intl';
import { useLayoutEffect, useRef } from 'react';
import { Button } from '../../components/ui/button';
import { Icon } from '../../components/ui/icon';
import { Panel } from '../../components/ui/panel';
import { actionNameKey, actionObjectKey } from '../action-name';
import { formatDuration } from '../duration';
import { type FarmStore, useFarm } from '../farm-store';

/** Pod kursor mogła właśnie wjechać następna czynność; klik był jeszcze w poprzednią. */
const SLOT_CHANGE_PAUSE_MS = 500;

export function QueuePanel() {
  const t = useTranslations('hud');
  const queueLimit = useFarm(({ farm }) => farm?.queueLimit ?? 0);

  return (
    <Panel tabIndex={-1} title={t('queue')} className="pointer-events-auto">
      <ol className="divide-y-2 divide-cream-deep">
        {Array.from({ length: queueLimit }, (_, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: miejsce w kolejce to jego pozycja
          <QueueSlot key={index} index={index} />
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

/** Mówi, czy w miejscu dopiero co zmieniła się czynność. Dodanie do pustego się nie liczy. */
function useJustReplaced(actionId: number | undefined): () => boolean {
  const shownId = useRef(actionId);
  const replacedAt = useRef(Number.NEGATIVE_INFINITY);

  useLayoutEffect(() => {
    if (shownId.current !== undefined && shownId.current !== actionId) {
      replacedAt.current = performance.now();
    }
    shownId.current = actionId;
  }, [actionId]);

  return () => performance.now() - replacedAt.current < SLOT_CHANGE_PAUSE_MS;
}

/** Znikający przycisk oddaje fokus panelowi, a nie następnej czynności. */
const focusPanelOnRemoval = (button: HTMLButtonElement | null) => () => {
  if (button && button === document.activeElement) {
    button.closest<HTMLElement>('.ui-panel')?.focus({ preventScroll: true });
  }
};

function QueueSlot({ index }: { index: number }) {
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
  const submit = useFarm((state) => state.submit);
  const justReplaced = useJustReplaced(actionId);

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
        // Klucz: wciśnięcie na poprzedniej czynności nie dokończy się na następnej.
        key={actionId}
        ref={focusPanelOnRemoval}
        variant="secondary"
        size="sm"
        icon="close"
        disabled={retrying}
        aria-label={t('hud.cancel', {
          name: object ? `${name}, ${object.toLocaleLowerCase(locale)}` : name,
        })}
        onClick={() => {
          if (!justReplaced()) submit({ type: 'cancelAction', actionId });
        }}
      />
    </li>
  );
}
