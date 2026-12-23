import Link from 'next/link';
import { getTranslations } from 'next-intl/server';
import { PREVIEW_SETS } from '../../../game/models/preview-sets';
import { PreviewView } from '../../../game/models/preview-view';

export default async function ModelPreviewPage({ searchParams }: PageProps<'/dev/models'>) {
  const t = await getTranslations('modelPreview');
  const requested = (await searchParams).set;
  const current = PREVIEW_SETS.find((set) => set === requested) ?? PREVIEW_SETS[0];

  return (
    <main>
      <PreviewView set={current} />
      <div className="pointer-events-none fixed top-4 left-4 z-10 rounded bg-white/85 px-4 py-3 text-slate-900">
        <h1 className="font-bold text-lg">{t('title')}</h1>
        <p className="text-sm">{t('cameraHint')}</p>
        <nav aria-label={t('setsLabel')} className="pointer-events-auto mt-2 flex gap-3 text-sm">
          {PREVIEW_SETS.map((set) => (
            <Link
              key={set}
              href={`/dev/models?set=${set}`}
              aria-current={set === current ? 'page' : undefined}
              className="underline aria-[current=page]:font-bold aria-[current=page]:no-underline"
            >
              {t(`sets.${set}`)}
            </Link>
          ))}
        </nav>
      </div>
    </main>
  );
}
