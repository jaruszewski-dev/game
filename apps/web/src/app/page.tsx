import { getTranslations } from 'next-intl/server';
import { getSession } from '../auth/server';
import { LogoutButton } from '../components/logout-button';
import { ButtonLink } from '../components/ui/button';
import { GameWindow } from '../components/ui/game-window';
import { WinterBackdrop } from '../components/ui/winter-backdrop';

export default async function HomePage() {
  const session = await getSession();
  const t = await getTranslations();

  return (
    <main className="relative isolate flex min-h-screen items-center justify-center py-16">
      <WinterBackdrop />
      <GameWindow
        title={t('common.title')}
        headingLevel={1}
        className="ui-hanging-sign ui-title-sign w-[560px]"
      >
        <div className="flex flex-col items-center gap-7 text-center">
          <p className="text-lg">{t('common.tagline')}</p>
          {session ? (
            <>
              <ButtonLink href="/game" size="lg" icon="house">
                {t('game.enter')}
              </ButtonLink>
              <LogoutButton />
            </>
          ) : (
            <div className="flex gap-5">
              <ButtonLink href="/login" size="lg">
                {t('auth.login.submit')}
              </ButtonLink>
              <ButtonLink href="/register" size="lg" variant="accent">
                {t('auth.register.submit')}
              </ButtonLink>
            </div>
          )}
        </div>
      </GameWindow>
    </main>
  );
}
