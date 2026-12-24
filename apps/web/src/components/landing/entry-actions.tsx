import { useTranslations } from 'next-intl';
import { LogoutButton } from '../logout-button';
import { ButtonLink } from '../ui/button';

/** Wejście do gry: konto i logowanie, a dla zalogowanego gracza gra i wylogowanie. */
export function EntryActions({ loggedIn }: { loggedIn: boolean }) {
  const t = useTranslations();

  return (
    <div className="flex items-center justify-center gap-6">
      {loggedIn ? (
        <>
          <ButtonLink href="/game" size="lg">
            {t('game.enter')}
          </ButtonLink>
          <LogoutButton />
        </>
      ) : (
        <>
          <ButtonLink href="/register" size="lg">
            {t('auth.register.submit')}
          </ButtonLink>
          <ButtonLink href="/login" size="lg" variant="secondary">
            {t('auth.login.submit')}
          </ButtonLink>
        </>
      )}
    </div>
  );
}
