import { startTileCount } from '@osada/db';
import Link from 'next/link';
import { getTranslations } from 'next-intl/server';

export default async function HomePage() {
  const t = await getTranslations('common');
  const tGame = await getTranslations('game');

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2">
      <h1 className="text-4xl font-bold">{t('title')}</h1>
      <p>{startTileCount()}</p>
      <Link href="/game" className="rounded border px-4 py-2 hover:underline">
        {tGame('enter')}
      </Link>
    </main>
  );
}
