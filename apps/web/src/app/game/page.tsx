import { getTranslations } from 'next-intl/server';
import { GameView } from '../../game/game-view';

export default async function GamePage() {
  const t = await getTranslations('common');

  return (
    <main>
      <h1 className="sr-only">{t('title')}</h1>
      <GameView />
    </main>
  );
}
