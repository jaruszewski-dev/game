import type { Metadata } from 'next';
import { getLocale, getTranslations } from 'next-intl/server';
import { getSession } from '../../auth/server';
import { EntryActions } from '../../components/landing/entry-actions';
import { Gallery } from '../../components/landing/gallery';
import { galleryItems } from '../../components/landing/gallery-items';
import { HeroVideo } from '../../components/landing/hero-video';
import { GameWindow } from '../../components/ui/game-window';
import { Icon } from '../../components/ui/icon';
import { ImageFrame } from '../../components/ui/image-frame';
import { SignHeading } from '../../components/ui/sign-heading';
import type { Locale } from '../../i18n/locale';

const POSTER = '/video/poster.webp';
const STORY = ['first', 'second', 'third'] as const;
const STEPS = [
  { key: 'clear', image: 'clearing' },
  { key: 'sow', image: 'sowing' },
  { key: 'harvest', image: 'harvest' },
  { key: 'sell' },
] as const;
const QUESTIONS = ['cost', 'platform', 'install', 'multiplayer', 'languages'] as const;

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
    <main className="flex flex-col items-center gap-32 pb-32">
      {/* Poniżej 1280 px strony nie widać, więc i kadru nie trzeba. */}
      <link
        rel="preload"
        as="image"
        href={POSTER}
        fetchPriority="high"
        media="(min-width: 1280px)"
      />
      <div className="flex w-full flex-col items-center gap-14 pt-12">
        <GameWindow
          title={t('common.title')}
          headingLevel={1}
          className="ui-hanging-sign ui-title-sign w-[680px]"
        >
          <div className="flex flex-col gap-6 text-center">
            <p className="text-lg">{t('common.tagline')}</p>
            <EntryActions loggedIn={loggedIn} />
          </div>
        </GameWindow>
        <HeroVideo
          src="/video/game.mp4"
          poster={POSTER}
          label={t('home.video.label')}
          playLabel={t('home.video.play')}
          pauseLabel={t('home.video.pause')}
        />
      </div>

      <div className="w-[1200px]">
        <GameWindow title={t('home.story.title')} className="w-[720px]">
          <div className="flex flex-col gap-5 text-lg leading-relaxed">
            {STORY.map((paragraph) => (
              <p key={paragraph}>{t(`home.story.${paragraph}`)}</p>
            ))}
          </div>
        </GameWindow>
      </div>

      <section aria-labelledby="how-to-play" className="flex w-[1200px] flex-col gap-12">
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

      <section aria-labelledby="gallery" className="flex w-[1200px] flex-col gap-12">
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

      <GameWindow title={t('home.questions.title')} className="w-[1040px]">
        <dl className="px-2">
          {QUESTIONS.map((question) => (
            <div
              key={question}
              className="grid grid-cols-[360px_1fr] items-baseline gap-6 border-cream-deep border-b-2 py-4 first:pt-0 last:border-b-0 last:pb-0"
            >
              <dt className="font-poster text-lg text-red-dark">
                {t(`home.questions.${question}.question`)}
              </dt>
              <dd className="text-lg">{t(`home.questions.${question}.answer`)}</dd>
            </div>
          ))}
        </dl>
      </GameWindow>

      <GameWindow title={t('home.closing')} className="ui-centered-title w-[680px]">
        <div className="py-2">
          <EntryActions loggedIn={loggedIn} />
        </div>
      </GameWindow>
    </main>
  );
}
