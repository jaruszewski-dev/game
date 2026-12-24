import { redirect } from 'next/navigation';
import { requireSession } from '../../auth/server';
import { LogoutButton } from '../../components/logout-button';
import { CreatorView } from '../../game/character/creator-view';
import { findAppearance } from '../../game/character/player';

export default async function CharacterPage() {
  const { user } = await requireSession();
  if (await findAppearance(user.id)) redirect('/game');

  return (
    <main>
      <CreatorView />
      <div className="absolute top-3 left-4 z-10">
        <LogoutButton />
      </div>
    </main>
  );
}
