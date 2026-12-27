'use client';

import { useEffect, useReducer, useRef, useState } from 'react';
import { Button } from '../ui/button';
import { SnowCap } from '../ui/snow-cap';
import { initialPlayback, playbackButton, playbackReducer, shouldPlay } from './playback';
import { pickVideoSize, posterSources, type VideoSize, videoFiles } from './video-version';

// Poniżej 1280 px strony nie widać, więc kadru nie trzeba. Powyżej film ma zawsze 1180 px:
// treść `ui-container` bez ramy `ui-screen`.
const POSTERS = posterSources(1180, '(min-width: 1280px)');

type HeroVideoProps = {
  /** Opis dla czytników ekranu. */
  label: string;
  playLabel: string;
  pauseLabel: string;
};

/** Film bez dźwięku na szerokość treści. Plik pobiera się dopiero, gdy ma grać. */
export function HeroVideo({ label, playLabel, pauseLabel }: HeroVideoProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, dispatch] = useReducer(playbackReducer, initialPlayback);
  // Wybrana raz: zmiana wielkości okna nie może przerwać filmu.
  const [size, setSize] = useState<VideoSize>();
  const wanted = shouldPlay(state);
  const button = playbackButton(state);

  useEffect(() => {
    if (!video.current) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const readMotion = () => dispatch({ type: 'reducedMotion', value: motion.matches });
    const readTab = () => dispatch({ type: 'tabVisible', value: !document.hidden });
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      if (!entry) return;
      // Ukryte wideo nie ma szerokości, więc wybór czeka, aż będzie widoczne.
      if (entry.isIntersecting) {
        const { width } = entry.target.getBoundingClientRect();
        setSize((picked) => picked ?? pickVideoSize(width, window.devicePixelRatio));
      }
      dispatch({ type: 'onScreen', value: entry.isIntersecting });
    });
    readMotion();
    readTab();
    observer.observe(video.current);
    motion.addEventListener('change', readMotion);
    document.addEventListener('visibilitychange', readTab);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', readMotion);
      document.removeEventListener('visibilitychange', readTab);
    };
  }, []);

  function apply(play: boolean) {
    if (!video.current) return;
    if (!play) {
      video.current.pause();
    } else if (video.current.paused) {
      video.current.play().catch((error: unknown) => {
        dispatch({ type: 'refused', errorName: error instanceof Error ? error.name : '' });
      });
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: `apply` używa tylko stałych wartości
  useEffect(() => apply(wanted), [wanted]);

  function toggle() {
    // Od razu, bo wideo mogła zatrzymać sama przeglądarka i wtedy `wanted` się nie zmieni.
    apply(shouldPlay(playbackReducer(state, { type: 'toggle' })));
    dispatch({ type: 'toggle' });
  }

  return (
    <div className="ui-screen">
      {/* Kadr jest pod filmem, a nie w `poster`, bo ten nie umie wybrać pliku bez JavaScriptu. */}
      <picture>
        {POSTERS.map(({ srcSet, media }) => (
          <source key={srcSet} srcSet={srcSet} media={media} />
        ))}
        <img className="ui-screen-poster" alt={label} aria-hidden="true" fetchPriority="high" />
      </picture>
      <video
        ref={video}
        className="ui-screen-picture"
        aria-label={label}
        width={1280}
        height={720}
        muted
        loop
        playsInline
        disablePictureInPicture
        preload="none"
        onPlay={() => dispatch({ type: 'playing', value: true })}
        onPause={() => dispatch({ type: 'playing', value: false })}
        onError={({ target, currentTarget }) => {
          // Błąd wcześniejszego `<source>` też tu trafia, ale po nim jest jeszcze następny plik.
          if (target === currentTarget || target === currentTarget.lastElementChild) {
            dispatch({ type: 'failed' });
          }
        }}
      >
        {size &&
          videoFiles(size).sources.map(({ src, type }) => (
            <source key={src} src={src} type={type} />
          ))}
      </video>
      <div className="ui-screen-snow">
        <SnowCap size="lg" />
      </div>
      {button && (
        <Button
          className="ui-screen-control"
          variant="secondary"
          icon={button}
          aria-label={button === 'play' ? playLabel : pauseLabel}
          onClick={toggle}
        />
      )}
    </div>
  );
}
