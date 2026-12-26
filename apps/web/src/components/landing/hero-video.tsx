'use client';

import { useEffect, useReducer, useRef } from 'react';
import { Button } from '../ui/button';
import { SnowCap } from '../ui/snow-cap';
import { initialPlayback, playbackButton, playbackReducer, shouldPlay } from './playback';

type HeroVideoProps = {
  src: string;
  poster: string;
  /** Opis dla czytników ekranu. */
  label: string;
  playLabel: string;
  pauseLabel: string;
};

/** Film bez dźwięku na szerokość treści. Plik pobiera się dopiero, gdy ma grać. */
export function HeroVideo({ src, poster, label, playLabel, pauseLabel }: HeroVideoProps) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, dispatch] = useReducer(playbackReducer, initialPlayback);
  const wanted = shouldPlay(state);
  const button = playbackButton(state);

  useEffect(() => {
    if (!video.current) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const readMotion = () => dispatch({ type: 'reducedMotion', value: motion.matches });
    const readTab = () => dispatch({ type: 'tabVisible', value: !document.hidden });
    const observer = new IntersectionObserver((entries) => {
      dispatch({ type: 'onScreen', value: entries.at(-1)?.isIntersecting ?? false });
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
      <video
        ref={video}
        className="ui-screen-picture"
        src={src}
        poster={poster}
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
        onError={() => dispatch({ type: 'failed' })}
      />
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
