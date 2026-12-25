import { useTranslations } from 'next-intl';
import { type ReactNode, type RefObject, useLayoutEffect, useRef, useState } from 'react';
import type { AuthErrorKey } from '../auth/errors';
import { Button } from '../components/ui/button';
import { ErrorMessage } from '../components/ui/error-message';
import { useFarm } from './farm-store';
import { focusWindowButton } from './hud/window-buttons';

type NoticeStackProps = {
  /** Komunikaty o komendach i łączności mają sens dopiero nad widoczną mapą. */
  gameVisible: boolean;
  logoutError: AuthErrorKey | null;
  onLogoutErrorDismiss: () => void;
  logoutButton: RefObject<HTMLButtonElement | null>;
};

type NoticeItem = {
  /** Nowy powód to nowy klucz, więc czytnik ekranu ogłosi go jak nowy komunikat. */
  key: string;
  title: string;
  action: ReactNode;
  /** Przejmuje fokus po ostatnim komunikacie. */
  focusNext: () => void;
};

/** Wszystkie komunikaty gry w jednym miejscu, najnowszy na dole. */
export function NoticeStack({
  gameVisible,
  logoutError,
  onLogoutErrorDismiss,
  logoutButton,
}: NoticeStackProps) {
  const t = useTranslations();
  const retrying = useFarm(({ connection }) => connection === 'retrying');
  const notice = useFarm((state) => state.notice);
  const retryNow = useFarm((state) => state.retryNow);
  const dismissNotice = useFarm((state) => state.dismissNotice);
  const [order, setOrder] = useState<readonly string[]>([]);

  const dismissButton = (onClick: () => void) => (
    <Button
      variant="secondary"
      size="sm"
      icon="close"
      aria-label={t('game.dismiss')}
      onClick={onClick}
    />
  );

  const items: NoticeItem[] = [];
  if (logoutError) {
    items.push({
      key: `logout-${logoutError}`,
      title: t(`auth.errors.${logoutError}`),
      action: dismissButton(onLogoutErrorDismiss),
      focusNext: () => logoutButton.current?.focus({ preventScroll: true }),
    });
  }
  if (gameVisible && notice) {
    items.push({
      key: `command-${notice}`,
      title: t(`errors.${notice}`),
      action: dismissButton(dismissNotice),
      focusNext: focusGame,
    });
  }
  if (gameVisible && retrying) {
    items.push({
      key: 'connection',
      title: t('errors.NETWORK'),
      action: (
        <Button variant="accent" size="sm" onClick={retryNow}>
          {t('game.tryNow')}
        </Button>
      ),
      focusNext: focusGame,
    });
  }

  const shown = order.flatMap((key) => items.find((item) => item.key === key) ?? []);
  const added = items.filter(({ key }) => !order.includes(key));
  const sorted = [...shown, ...added];
  if (added.length > 0 || shown.length < order.length) setOrder(sorted.map(({ key }) => key));

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-30 mx-auto flex max-w-160 flex-col items-center gap-4">
      {sorted.map(({ key, ...item }) => (
        <Notice key={key} {...item} />
      ))}
    </div>
  );
}

/** Otwarte okno, a bez niego pierwszy przycisk HUD. */
function focusGame() {
  const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
  if (dialog) dialog.focus({ preventScroll: true });
  else focusWindowButton('shop');
}

function Notice({ title, action, focusNext }: Omit<NoticeItem, 'key'>) {
  const box = useRef<HTMLDivElement>(null);
  const passFocus = useRef(focusNext);

  // Znikający komunikat oddaje fokus sąsiadowi. Sprzątanie działa, zanim element zniknie.
  useLayoutEffect(() => {
    const element = box.current;
    return () => {
      if (!element?.contains(document.activeElement)) return;
      const neighbour = element.nextElementSibling ?? element.previousElementSibling;
      const button = neighbour?.querySelector('button');
      if (button) button.focus({ preventScroll: true });
      else passFocus.current();
    };
  }, []);

  return (
    <div ref={box} className="pointer-events-auto">
      <ErrorMessage title={title} action={action} />
    </div>
  );
}
