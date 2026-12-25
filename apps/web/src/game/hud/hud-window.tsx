import { useTranslations } from 'next-intl';
import { type ReactNode, useCallback, useEffect, useRef } from 'react';
import { GameWindow } from '../../components/ui/game-window';
import { useFarm, type WindowId } from '../farm-store';
import { focusWindowButton } from './window-buttons';

type HudWindowProps = {
  id: WindowId;
  title: string;
  /** Klasa z szerokością okna. */
  width?: string;
  children: ReactNode;
};

/** Okno otwierane z HUD. Nie jest modalne: gra toczy się dalej, a panele zostają widoczne. */
export function HudWindow({ id, title, width = 'w-160', children }: HudWindowProps) {
  const t = useTranslations('hud');
  const setWindow = useFarm((state) => state.setWindow);
  const box = useRef<HTMLElement>(null);

  const close = useCallback(() => {
    setWindow(null);
    focusWindowButton(id);
  }, [setWindow, id]);

  useEffect(() => box.current?.focus({ preventScroll: true }), []);

  useEffect(() => {
    // Na dokumencie, bo fokus mógł przepaść, np. po kliknięciu w puste miejsce.
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('keydown', closeOnEscape);
    return () => document.removeEventListener('keydown', closeOnEscape);
  }, [close]);

  return (
    // Odstępy: górny pasek nad oknem i miejsce na komunikat pod nim.
    <div className="pointer-events-none fixed inset-x-0 top-24 bottom-28 z-20 flex items-center justify-center">
      <GameWindow
        ref={box}
        role="dialog"
        tabIndex={-1}
        title={title}
        onClose={close}
        closeLabel={t('closeWindow')}
        className={`pointer-events-auto ${width}`}
      >
        {children}
      </GameWindow>
    </div>
  );
}
