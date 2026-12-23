import { getTranslations } from 'next-intl/server';
import { PreviewView } from '../../../game/models/preview-view';

export default async function ModelPreviewPage() {
  const t = await getTranslations('modelPreview');

  return (
    <main>
      <PreviewView />
      <div className="pointer-events-none fixed top-4 left-4 z-10 rounded bg-white/85 px-4 py-3 text-slate-900">
        <h1 className="font-bold text-lg">{t('title')}</h1>
        <p className="text-sm">{t('cameraHint')}</p>
      </div>
    </main>
  );
}
