import type { FarmState } from '@osada/game-core';
import { CROPS, type TilePosition } from '@osada/game-data';
import { useTranslations } from 'next-intl';
import { useEffect, useRef } from 'react';
import { CostButton } from '../components/ui/cost-button';
import { GameWindow } from '../components/ui/game-window';
import { Icon } from '../components/ui/icon';
import { actionNameKey, tileNameKey } from './action-name';
import { formatDuration } from './duration';
import { useFarm } from './farm-store';
import { HUD_FREE_FROM } from './hud/hud-area';
import { type Place, type ScreenAnchors, useScreenAnchor } from './screen-anchors';
import { placeMenu } from './screen-place';
import { type TileOption, tileMenu } from './tile-menu';

/** Menu wybranego pola. */
export function TileMenuWindow({ anchors }: { anchors: ScreenAnchors }) {
  const tile = useFarm((state) => state.selectedTile);
  const farm = useFarm((state) => state.farm);
  if (!tile || !farm) return null;
  // Klucz: inne pole to nowe menu, z fokusem na pierwszej czynności.
  return <OpenMenu key={`${tile.x}/${tile.y}`} anchors={anchors} tile={tile} farm={farm} />;
}

const placeWindow: Place = (element, point) => {
  // Pole za kamerą: menu zostaje tam, gdzie było.
  if (!point) return;
  const size = { width: element.offsetWidth, height: element.offsetHeight };
  const { x, y } = placeMenu(
    point,
    size,
    { width: innerWidth, height: innerHeight },
    HUD_FREE_FROM,
  );
  element.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
};

type OpenMenuProps = { anchors: ScreenAnchors; tile: TilePosition; farm: FarmState };

function OpenMenu({ anchors, tile, farm }: OpenMenuProps) {
  const t = useTranslations();
  const now = useFarm((state) => state.now);
  const retrying = useFarm(({ connection }) => connection === 'retrying');
  const submit = useFarm((state) => state.submit);
  const selectTile = useFarm((state) => state.selectTile);
  const box = useRef<HTMLDivElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  useScreenAnchor(box, anchors, tile, 0.4, placeWindow);

  useEffect(() => {
    const first =
      actions.current?.querySelector<HTMLElement>('button:enabled') ??
      box.current?.querySelector<HTMLElement>('button');
    first?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') selectTile(null);
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [selectTile]);

  const { options, reason, growing, queued } = tileMenu(farm, tile, now);
  const sowing = options[0]?.command.type === 'sow';

  const nameOf = ({ command }: TileOption) =>
    command.type === 'sow' ? t(CROPS[command.cropId].nameKey) : t(`game.menu.${command.type}`);

  return (
    <div ref={box} className="fixed top-0 left-0 z-20 w-100">
      <GameWindow
        title={t(tileNameKey(farm, tile))}
        onClose={() => selectTile(null)}
        closeLabel={t('game.menu.close')}
      >
        <div ref={actions} className="grid gap-3">
          {sowing && <p className="font-semibold">{t('game.menu.chooseSeeds')}</p>}
          {options.map((option) => {
            const { command, energyCost, durationMs } = option;
            return (
              <CostButton
                key={command.type === 'sow' ? command.cropId : command.type}
                disabled={retrying}
                note={
                  command.type === 'sow' &&
                  t('game.menu.owned', { count: farm.inventory.seeds[command.cropId] })
                }
                costs={[
                  { icon: 'energy', label: t('game.menu.energy'), value: energyCost },
                  { icon: 'clock', label: t('game.menu.time'), value: formatDuration(durationMs) },
                ]}
                onClick={() => {
                  submit(command);
                  selectTile(null);
                }}
              >
                {nameOf(option)}
              </CostButton>
            );
          })}
          {reason && options.length === 0 && <p>{t(`errors.${reason}`)}</p>}
          {growing && (
            <p className="flex items-center gap-2">
              <Icon name="clock" />
              {t('game.menu.growing', { time: formatDuration(growing.remainingMs) })}
            </p>
          )}
          {queued && (
            <div className="grid gap-1">
              <p className="font-semibold">{t(actionNameKey(queued.command))}</p>
              <p className="flex items-center gap-2">
                <Icon name="clock" />
                {queued.startsAt <= now
                  ? t('game.menu.running', { time: formatDuration(queued.finishesAt - now) })
                  : t('game.menu.waiting', { time: formatDuration(queued.startsAt - now) })}
              </p>
            </div>
          )}
        </div>
      </GameWindow>
    </div>
  );
}
