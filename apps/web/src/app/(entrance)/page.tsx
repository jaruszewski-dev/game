import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { getSession } from '../../auth/server';
import { EntryActions } from '../../components/landing/entry-actions';
import { Gallery } from '../../components/landing/gallery';
import { galleryItems } from '../../components/landing/gallery-items';
import { HeaderActions } from '../../components/landing/header-actions';
import { HeroVideo } from '../../components/landing/hero-video';
import { LanguageSwitcher } from '../../components/language-switcher';
import { BrandLink } from '../../components/ui/brand-link';
import { GameWindow } from '../../components/ui/game-window';
import { Icon } from '../../components/ui/icon';
import { ImageFrame } from '../../components/ui/image-frame';
import { PageBar } from '../../components/ui/page-bar';
import { SignHeading } from '../../components/ui/sign-heading';
import { TextPlate } from '../../components/ui/text-plate';
import type { Locale } from '../../i18n/locale';

const POSTER = '/video/poster.webp';
const STORY = ['first', 'second', 'third'] as const;
const STEPS = [
  { key: 'clear', image: 'clearing' },
  { key: 'sow', image: 'sowing' },
  { key: 'harvest', image: 'harvest' },
  { key: 'sell' },
] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations();
  const title = t('common.title');
  const description = t('common.tagline');
  const address = process.env.BETTER_AUTH_URL;
  const images = [{ url: '/preview.jpg', width: 1200, height: 630, alt: t('home.previewAlt') }];

  return {
    title,
    description,
    // Bez adresu gry podgląd linku nie zadziała, ale strona tak.
    metadataBase: address ? new URL(address) : undefined,
    openGraph: { type: 'website', url: '/', siteName: title, title, description, images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

/** Czasownik kroku („Karczuj:”) plakatową czcionką, dalej zwykły tekst. */
function StepText({ children }: { children: string }) {
  const end = children.indexOf(':') + 1;
  return (
    <>
      <strong className="font-normal font-poster text-red-dark text-xl uppercase">
        {children.slice(0, end)}
      </strong>
      {children.slice(end)}
    </>
  );
}

export default async function HomePage() {
  const loggedIn = (await getSession()) !== null;
  const locale = (await getLocale()) as Locale;
  const t = await getTranslations();

  return (
    <>
      <PageBar as="header">
        <h1>
          <BrandLink href="#top">{t('common.title')}</BrandLink>
        </h1>
        <div className="flex items-center gap-4">
          <LanguageSwitcher className="mr-4" />
          <HeaderActions loggedIn={loggedIn} />
        </div>
      </PageBar>

      <main className="ui-container flex flex-col items-center gap-24 pb-28">
        {/* Poniżej 1280 px strony nie widać, więc i kadru nie trzeba. */}
        <link
          rel="preload"
          as="image"
          href={POSTER}
          fetchPriority="high"
          media="(min-width: 1280px)"
        />
        <div className="flex w-full flex-col gap-9 pt-7">
          <TextPlate>{t('common.tagline')}</TextPlate>
          <HeroVideo
            src="/video/game.mp4"
            poster={POSTER}
            label={t('home.video.label')}
            playLabel={t('home.video.play')}
            pauseLabel={t('home.video.pause')}
          />
        </div>

        <GameWindow title={t('home.story.title')} className="w-full">
          <div className="grid grid-cols-3 gap-10 text-lg leading-relaxed">
            {STORY.map((paragraph) => (
              <p key={paragraph}>{t(`home.story.${paragraph}`)}</p>
            ))}
          </div>
        </GameWindow>

        <section aria-labelledby="how-to-play" className="flex w-full flex-col gap-12">
          <SignHeading id="how-to-play">{t('home.steps.title')}</SignHeading>
          <ol className="grid grid-cols-4 gap-7">
            {STEPS.map((step, index) => {
              const text = <StepText>{t(`home.steps.${step.key}`)}</StepText>;
              return (
                <li key={step.key} className="grid">
                  {'image' in step ? (
                    <ImageFrame
                      src={`/gallery/${step.image}.webp`}
                      alt={t(`home.gallery.${step.image}.alt`)}
                      sizes="300px"
                      badge={index + 1}
                    >
                      {text}
                    </ImageFrame>
                  ) : (
                    <ImageFrame
                      drawing={
                        <>
                          <Icon name="basket" size={104} />
                          <Icon name="coin" size={72} />
                        </>
                      }
                      badge={index + 1}
                    >
                      {text}
                    </ImageFrame>
                  )}
                </li>
              );
            })}
          </ol>
        </section>

        <section aria-labelledby="gallery" className="flex w-full flex-col gap-12">
          <SignHeading id="gallery">{t('home.gallery.title')}</SignHeading>
          <Gallery
            closeLabel={t('home.gallery.close')}
            items={galleryItems(locale).map(({ src, titleKey, altKey }) => ({
              src,
              title: t(titleKey),
              alt: t(altKey),
            }))}
          />
        </section>

        <GameWindow title={t('home.closing')} className="ui-centered-title w-full">
          <div className="py-2">
            <EntryActions loggedIn={loggedIn} />
          </div>
        </GameWindow>
      </main>

      <PageBar as="footer">
        <p className="flex items-baseline gap-3">
          <span className="font-poster text-lg uppercase">{t('common.title')}</span>
          <span>{String(new Date().getFullYear())}</span>
        </p>
      </PageBar>
    </>
  );
}
