'use client';

import { useTranslations } from 'next-intl';
import { type Ref, useActionState } from 'react';
import { leaveTo, postAuth } from '../auth/client';
import type { AuthErrorKey } from '../auth/errors';
import { Button } from './ui/button';
import { ErrorMessage } from './ui/error-message';

type LogoutButtonProps = {
  ref?: Ref<HTMLButtonElement>;
  /** Przejmuje pokazanie błędu; `null` na początku każdej próby. Bez tego błąd jest pod przyciskiem. */
  onError?: (error: AuthErrorKey | null) => void;
};

export function LogoutButton({ ref, onError }: LogoutButtonProps) {
  const t = useTranslations('auth');
  const [error, logOut, pending] = useActionState(async () => {
    const failure = (await postAuth('sign-out')) ?? (await leaveTo('/'));
    onError?.(failure);
    return failure;
  }, undefined);

  return (
    <form
      action={logOut}
      // Nie w akcji: tam React odłożyłby zmianę do jej końca.
      onSubmit={() => onError?.(null)}
      className="flex flex-col items-start gap-4"
    >
      <Button ref={ref} type="submit" variant="secondary" size="sm" disabled={pending}>
        {t('logout')}
      </Button>
      {error && !onError && <ErrorMessage title={t(`errors.${error}`)} />}
    </form>
  );
}
