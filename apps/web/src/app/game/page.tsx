import { getTranslations } from 'next-intl/server';
import { requireSession } from '../../auth/server';
import { LogoutButton } from '../../components/logout-button';
import { GameView } from '../../game/game-view';

export default async function GamePage() {
  await requireSession();
  const t = await getTranslations('common');

  return (
    <main>
      <h1 className="sr-only">{t('title')}</h1>
      <GameView />
      <div className="absolute top-3 left-4 z-10">
        <LogoutButton />
      </div>
    </main>
  );
}
