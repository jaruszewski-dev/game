import { useTranslations } from 'next-intl';
import { Button } from '../../components/ui/button';
import type { IconName } from '../../components/ui/icon';
import { useFarm, type WindowId } from '../farm-store';

const WINDOWS: readonly { id: WindowId; icon: IconName }[] = [
  { id: 'shop', icon: 'seeds' },
  { id: 'market', icon: 'basket' },
];

const buttonId = (id: WindowId) => `window-button-${id}`;

/** Zamknięte okno oddaje fokus przyciskowi, który je otwiera. */
export const focusWindowButton = (id: WindowId) =>
  document.getElementById(buttonId(id))?.focus({ preventScroll: true });

export function WindowButtons() {
  const t = useTranslations('hud.windows');
  const openWindow = useFarm((state) => state.openWindow);
  const setWindow = useFarm((state) => state.setWindow);

  return (
    <div className="pointer-events-auto flex gap-3">
      {WINDOWS.map(({ id, icon }) => (
        <Button
          key={id}
          id={buttonId(id)}
          variant="accent"
          size="sm"
          icon={icon}
          className="flex-1"
          aria-expanded={openWindow === id}
          onClick={() => setWindow(openWindow === id ? null : id)}
        >
          {t(id)}
        </Button>
      ))}
    </div>
  );
}
