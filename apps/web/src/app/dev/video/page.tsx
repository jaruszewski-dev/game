import { CreatorView } from '../../../game/character/creator-view';
import { TrailerView } from '../../../game/trailer/trailer-view';

/** Scena, z której `pnpm --filter web record:video` nagrywa wideo i obrazy strony głównej. */
export default async function VideoPage({ searchParams }: PageProps<'/dev/video'>) {
  const { view, scale } = await searchParams;
  if (view === 'creator') return <CreatorView />;
  return <TrailerView pixelRatio={scale === '1' ? 1 : 2} />;
}
