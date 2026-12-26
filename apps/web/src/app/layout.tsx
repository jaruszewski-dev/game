import type { Metadata } from 'next';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';
import { ExceptLanding } from '../components/except-landing';
import { LanguageSwitcher } from '../components/language-switcher';
import { MinWidthGate } from '../components/min-width-gate';
import { sceneColors } from '../components/ui/scene-colors';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('common');
  return { title: t('title') };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();

  return (
    <html lang={locale} style={sceneColors}>
      <body>
        <NextIntlClientProvider>
          <MinWidthGate>
            <ExceptLanding>
              <LanguageSwitcher className="absolute top-3 right-4 z-10" />
            </ExceptLanding>
            {children}
          </MinWidthGate>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
