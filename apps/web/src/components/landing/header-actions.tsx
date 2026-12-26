'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import type { AuthErrorKey } from '../../auth/errors';
import { LogoutButton } from '../logout-button';
import { ButtonLink } from '../ui/button';
import { ErrorMessage } from '../ui/error-message';

/** Wejście do gry w nagłówku strony. Błąd wylogowania pokazuje się pod paskiem, żeby go nie rozpychać. */
export function HeaderActions({ loggedIn }: { loggedIn: boolean }) {
  const t = useTranslations();
  const [error, setError] = useState<AuthErrorKey | null>(null);

  if (!loggedIn) {
    return (
      <>
        <ButtonLink href="/login" size="sm" variant="secondary">
          {t('auth.login.submit')}
        </ButtonLink>
        <ButtonLink href="/register" size="sm">
          {t('auth.register.submit')}
        </ButtonLink>
      </>
    );
  }

  return (
    <>
      <ButtonLink href="/game" size="sm">
        {t('game.enter')}
      </ButtonLink>
      <LogoutButton onError={setError} />
      {error && (
        <div className="absolute top-full right-0 mt-5">
          <ErrorMessage title={t(`auth.errors.${error}`)} />
        </div>
      )}
    </>
  );
}
