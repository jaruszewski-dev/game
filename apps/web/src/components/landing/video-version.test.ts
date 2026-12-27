import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codecs } from '../../../test/mp4';
import { pickVideoSize, posterSources, videoFiles } from './video-version';

const PUBLIC = join(import.meta.dirname, '../../../public');

describe('pickVideoSize', () => {
  it.each([
    // Zwykły ekran i dokładne granice.
    [640, 1, '720p'],
    [1279, 1, '720p'],
    [1280, 1, '720p'],
    [1281, 1, '1080p'],
    [1920, 1, '1080p'],
    [1921, 1, '1440p'],
    [2560, 1, '1440p'],
    // Ułamkowa gęstość, także tuż za granicą.
    [1024, 1.25, '720p'],
    [1025, 1.25, '1080p'],
    [1536, 1.25, '1080p'],
    [1537, 1.25, '1440p'],
    [853, 1.5, '720p'],
    [854, 1.5, '1080p'],
    [1280, 1.5, '1080p'],
    [1281, 1.5, '1440p'],
    // Ułamkowa szerokość nie jest zaokrąglana w dół.
    [1280.25, 1, '1080p'],
    [1920.25, 1, '1440p'],
    // Najszersza treść strony: 1200 px.
    [1200, 1, '720p'],
    [1200, 1.25, '1080p'],
    [1200, 1.5, '1080p'],
    [1200, 2, '1440p'],
    // Ekran gęsty i oddalona strona.
    [640, 2, '720p'],
    [960, 2, '1080p'],
    [961, 2, '1440p'],
    [1920, 0.5, '720p'],
    // Żaden plik nie wystarcza, więc największy.
    [2561, 1, '1440p'],
    [3840, 2, '1440p'],
    [7680, 3, '1440p'],
  ] as const)('%d px przy gęstości %d: %s', (cssWidth, pixelRatio, size) => {
    expect(pickVideoSize(cssWidth, pixelRatio)).toBe(size);
  });
});

describe('posterSources', () => {
  // Szerokość filmu na stronie: 1200 px treści bez ramy.
  const WIDTH = 1180;
  const VISIBLE = '(min-width: 1280px)';

  /** Jak przeglądarka: pierwszy `<source>`, którego warunek gęstości jest spełniony. */
  function pickPoster(pixelRatio: number) {
    return posterSources(WIDTH, VISIBLE).find(({ media }) => {
      const limit = /\(max-resolution: ([\d.]+)dppx\)/.exec(media)?.[1];
      return limit === undefined || pixelRatio <= Number(limit);
    })?.srcSet;
  }

  it.each([1, 1.1, 1.25, 1.5, 1.75, 2])('przy gęstości %d wybiera kadr wersji filmu', (ratio) => {
    expect(pickPoster(ratio)).toBe(videoFiles(pickVideoSize(WIDTH, ratio)).poster);
  });

  it('żaden kadr nie pobiera się, gdy strony nie widać', () => {
    for (const { media } of posterSources(WIDTH, VISIBLE)) {
      expect(media.startsWith(VISIBLE)).toBe(true);
    }
  });
});

describe.each([
  ['720p', 'av01.0.05M.10', 'avc1.64001F'],
  ['1080p', 'av01.0.08M.10', 'avc1.640028'],
  ['1440p', 'av01.0.12M.10', 'avc1.640032'],
] as const)('videoFiles: %s', (size, av1, h264) => {
  const { poster, sources } = videoFiles(size);

  it('daje plakat tej samej wielkości i najpierw AV1, potem H.264', () => {
    expect(poster).toBe(`/video/poster-${size}.webp`);
    expect(sources).toEqual([
      { src: `/video/game-${size}.av1.mp4`, type: `video/mp4; codecs="${av1}"` },
      { src: `/video/game-${size}.h264.mp4`, type: `video/mp4; codecs="${h264}"` },
    ]);
  });

  it('każdy plik istnieje', () => {
    const paths = [poster, ...sources.map(({ src }) => src)];
    expect(paths.filter((path) => !existsSync(join(PUBLIC, path)))).toEqual([]);
  });

  it('podaje kodeki zapisane w plikach', () => {
    const inFiles = sources.map(({ src }) => codecs(readFileSync(join(PUBLIC, src))));
    expect(sources.map(({ type }) => type)).toEqual(
      inFiles.map((value) => `video/mp4; codecs="${value}"`),
    );
  });
});
