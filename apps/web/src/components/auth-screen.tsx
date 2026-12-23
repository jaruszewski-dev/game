import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getSession } from '../auth/server';
import { AuthForm } from './auth-form';
import { ButtonLink } from './ui/button';
import { GameWindow } from './ui/game-window';
import { WinterBackdrop } from './ui/winter-backdrop';

/** Wspólny ekran `/login` i `/register`. */
export async function AuthScreen({ mode }: { mode: 'login' | 'register' }) {
  if (await getSession()) redirect('/game');
  const t = await getTranslations(`auth.${mode}`);

  return (
    <main className="relative isolate flex min-h-screen items-center justify-center py-16">
      <WinterBackdrop />
      <GameWindow
        title={t('title')}
        headingLevel={1}
        className="ui-hanging-sign w-[480px]"
        footer={
          <>
            <p className="mr-auto self-center text-cream">{t('switchText')}</p>
            <ButtonLink href={mode === 'login' ? '/register' : '/login'} variant="accent" size="sm">
              {t('switchLink')}
            </ButtonLink>
          </>
        }
      >
        <AuthForm mode={mode} />
      </GameWindow>
    </main>
  );
}
