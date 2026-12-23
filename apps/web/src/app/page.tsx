import { startTileCount } from '@osada/db';
import { getTranslations } from 'next-intl/server';

export default async function HomePage() {
  const t = await getTranslations('common');

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-2">
      <h1 className="text-4xl font-bold">{t('title')}</h1>
      <p>{startTileCount()}</p>
    </main>
  );
}
