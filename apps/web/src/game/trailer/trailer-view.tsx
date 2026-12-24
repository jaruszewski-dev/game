'use client';

import dynamic from 'next/dynamic';
import { useCallback, useEffect, useRef } from 'react';
import type { DrawCue } from './stage';
import { STILLS, type StillId } from './stills';
import { cueAt, FRAMES, VIDEO } from './timeline';

const Stage = dynamic(() => import('./stage'), { ssr: false });

/** Obrazy strony są mniejsze niż wideo. */
const STILL_WIDTH = 1600;

type Picture = { type: 'image/png' | 'image/webp'; quality?: number };

/** To woła `scripts/record-video.ts`. Obrazy wracają jako base64, bo tylko tekst przechodzi. */
export type Recorder = {
  frames: number;
  fps: number;
  stills: readonly string[];
  frame(index: number, picture: Picture): Promise<string>;
  still(id: string, picture: Picture): Promise<string>;
};

declare global {
  interface Window {
    recorder?: Recorder;
  }
}

/** Scena rysuje się większa i tu maleje: krawędzie są gładsze, a film lżejszy. */
async function encode(source: HTMLCanvasElement, width: number, { type, quality }: Picture) {
  const canvas = new OffscreenCanvas(width, (width * VIDEO.height) / VIDEO.width);
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error('Brak kontekstu 2D');
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const blob = await canvas.convertToBlob({ type, quality });
  const url = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
  return url.slice(url.indexOf(',') + 1);
}

/** Podgląd wideo w pętli. Nagrywanie zatrzymuje go i samo prosi o kolejne klatki. */
export function TrailerView({ pixelRatio }: { pixelRatio: number }) {
  const playback = useRef(0);

  useEffect(
    () => () => {
      cancelAnimationFrame(playback.current);
      window.recorder = undefined;
    },
    [],
  );

  const start = useCallback((draw: DrawCue) => {
    const stop = () => cancelAnimationFrame(playback.current);
    window.recorder = {
      frames: FRAMES,
      fps: VIDEO.fps,
      stills: Object.keys(STILLS),
      frame(index, picture) {
        stop();
        return encode(draw(cueAt(index)), VIDEO.width, picture);
      },
      still(id, picture) {
        stop();
        return encode(draw(STILLS[id as StillId], { stillOnly: true }), STILL_WIDTH, picture);
      },
    };
    let began: number | undefined;
    const tick = (now: number) => {
      began ??= now;
      draw(cueAt(Math.floor(((now - began) / 1000) * VIDEO.fps)));
      playback.current = requestAnimationFrame(tick);
    };
    playback.current = requestAnimationFrame(tick);
  }, []);

  return <Stage pixelRatio={pixelRatio} onReady={start} />;
}
