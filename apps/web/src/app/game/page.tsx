import { getTranslations } from 'next-intl/server';
import { LogoutButton } from '../../components/logout-button';
import { requirePlayer } from '../../game/character/player';
import { GameView } from '../../game/game-view';

export default async function GamePage() {
  const { appearance } = await requirePlayer();
  const t = await getTranslations('common');

  return (
    <main>
      <h1 className="sr-only">{t('title')}</h1>
      {/* Ta sama flaga włącza zegar testowy: `server/clock.ts`. */}
      <GameView appearance={appearance} testHook={process.env.DEV_PREVIEW === '1'} />
      <div className="absolute top-3 left-4 z-10">
        <LogoutButton />
      </div>
    </main>
  );
}
