import { useLayoutEffect, useRef } from 'react';

const isDisabled = (element: Element) => element.matches(':disabled');

/**
 * Nieaktywna albo usunięta kontrolka gubi fokus, więc przejmuje go okno. Kontrolka, która znów
 * działa, odzyskuje go, chyba że gracz przeszedł tymczasem gdzie indziej. Zwraca `ref` elementu
 * z kontrolkami; komponent musi się renderować przy każdej zmianie ich `disabled`.
 */
export function useKeptFocus<T extends HTMLElement>() {
  const box = useRef<T>(null);
  const waiting = useRef<HTMLElement | null>(null);

  useLayoutEffect(() => {
    const dialog = box.current?.closest<HTMLElement>('[role="dialog"]');
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && box.current?.contains(focused) && isDisabled(focused)) {
      waiting.current = focused;
      dialog?.focus({ preventScroll: true });
    } else if (waiting.current && focused !== dialog) {
      waiting.current = null;
    } else if (waiting.current && !isDisabled(waiting.current)) {
      waiting.current.focus({ preventScroll: true });
      waiting.current = null;
    }
  });

  useLayoutEffect(() => {
    const controls = box.current;
    return () => {
      if (controls?.contains(document.activeElement)) {
        controls.closest<HTMLElement>('[role="dialog"]')?.focus({ preventScroll: true });
      }
    };
  }, []);

  return box;
}
