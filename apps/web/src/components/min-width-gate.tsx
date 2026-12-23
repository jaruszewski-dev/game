import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

/**
 * Próg jest w px, bo `xl` (80rem) zależy od rozmiaru czcionki w przeglądarce.
 * CSS tylko ukrywa grę, więc zwężenie okna nie kasuje jej stanu.
 */
export async function MinWidthGate({ children }: { children: ReactNode }) {
  const t = await getTranslations('minWidth');

  return (
    <>
      <div data-testid="min-width-notice" className="min-[1280px]:hidden">
        <main className="flex min-h-screen flex-col items-center justify-center gap-2 p-4 text-center">
          <h1 className="text-2xl font-bold">{t('title')}</h1>
          <p>{t('description')}</p>
        </main>
      </div>
      <div className="hidden min-[1280px]:contents">{children}</div>
    </>
  );
}
