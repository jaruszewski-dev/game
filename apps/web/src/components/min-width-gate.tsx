import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { GameWindow } from './ui/game-window';
import { WinterBackdrop } from './ui/winter-backdrop';

/**
 * Próg jest w px, bo `xl` (80rem) zależy od rozmiaru czcionki w przeglądarce.
 * CSS tylko ukrywa grę, więc zwężenie okna nie kasuje jej stanu.
 */
export async function MinWidthGate({ children }: { children: ReactNode }) {
  const t = await getTranslations('minWidth');

  return (
    <>
      <div data-testid="min-width-notice" className="min-[1280px]:hidden">
        <main className="relative isolate flex min-h-screen items-center justify-center p-6">
          <WinterBackdrop />
          <GameWindow title={t('title')} headingLevel={1} className="ui-hanging-sign max-w-xl">
            <div className="flex flex-col items-center gap-5 text-center text-lg">
              <NarrowWindowDrawing />
              <p>{t('description')}</p>
            </div>
          </GameWindow>
        </main>
      </div>
      <div className="hidden min-[1280px]:contents">{children}</div>
    </>
  );
}

/** Dom ściśnięty w za wąskim oknie i strzałki, które je rozsuwają. */
function NarrowWindowDrawing() {
  return (
    <svg viewBox="0 0 240 110" width="240" height="110" aria-hidden="true">
      <path
        fill="var(--color-red)"
        d="M62 42v14H34v12L4 49l30-19v12zM178 42v14h28v12l30-19-30-19v12z"
      />
      <rect x="76" y="4" width="88" height="102" rx="8" fill="var(--color-navy)" />
      <path fill="var(--color-sky)" d="M84 22h72v76H84z" />
      <path fill="var(--color-mustard)" d="M84 10h8v6h-8zM96 10h8v6h-8z" />
      <path fill="var(--color-snow)" d="M84 84c20-8 48-6 72 0v14H84z" />
      <path fill="var(--color-navy-light)" d="M132 40h8v18h-8z" />
      <path fill="var(--color-red-light)" d="M97 56h46v34H97z" />
      <path fill="var(--color-mustard-light)" d="M112 64h16v16h-16z" />
      <path stroke="var(--color-red-dark)" strokeWidth="2.5" d="M120 64v16M112 72h16" />
      <path fill="var(--color-snow-deep)" d="m120 34 36 27v5h-8l-28-21-28 21h-8v-5z" />
      <path fill="var(--color-snow)" d="m120 30 36 27v5h-8l-28-21-28 21h-8v-5z" />
    </svg>
  );
}
