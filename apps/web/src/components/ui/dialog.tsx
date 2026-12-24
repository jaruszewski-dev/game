'use client';

import { type MouseEvent, type ReactNode, useEffect, useRef } from 'react';
import { GameWindow } from './game-window';

type GameDialogProps = {
  title: string;
  closeLabel: string;
  /** Okno jest już zamknięte; rodzic przestaje je renderować. */
  onClose: () => void;
  className?: string;
  children: ReactNode;
};

/**
 * Okno nad całą stroną, otwarte tak długo, jak jest renderowane. Zamyka je przycisk, Esc
 * i kliknięcie obok. Pułapkę na fokus i jego powrót zapewnia natywny `<dialog>`.
 */
export function GameDialog({
  title,
  closeLabel,
  onClose,
  className = '',
  children,
}: GameDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function closeOutside(event: MouseEvent<HTMLDialogElement>) {
    if (event.target !== event.currentTarget) return;
    const { left, right, top, bottom } = event.currentTarget.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < left || x > right || y < top || y > bottom) event.currentTarget.close();
  }

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: klawiaturą zamyka Esc, obsługuje go `<dialog>`
    <dialog
      ref={dialog}
      aria-label={title}
      className={`ui-dialog ${className}`}
      onClick={closeOutside}
      // `close` przychodzi z opóźnieniem: w tym czasie okno mogło się znów otworzyć.
      onClose={(event) => {
        if (!event.currentTarget.open) onClose();
      }}
    >
      <GameWindow title={title} closeLabel={closeLabel} onClose={() => dialog.current?.close()}>
        {children}
      </GameWindow>
    </dialog>
  );
}
