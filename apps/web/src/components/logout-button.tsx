'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { leaveTo, postAuth } from '../auth/client';
import { Button } from './ui/button';
import { ErrorMessage } from './ui/error-message';

export function LogoutButton() {
  const t = useTranslations('auth');
  const [error, logOut, pending] = useActionState(
    async () => (await postAuth('sign-out')) ?? leaveTo('/'),
    undefined,
  );

  return (
    <form action={logOut} className="flex flex-col items-start gap-4">
      <Button type="submit" variant="secondary" size="sm" disabled={pending}>
        {t('logout')}
      </Button>
      {error && <ErrorMessage title={t(`errors.${error}`)} />}
    </form>
  );
}
