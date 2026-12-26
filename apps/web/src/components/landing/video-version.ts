/** Wersje filmu od najmniejszej. Kodeki są wpisane w pliki, pilnuje ich test. */
const VERSIONS = [
  { size: '720p', width: 1280, av1: 'av01.0.05M.10', h264: 'avc1.64001F' },
  { size: '1080p', width: 1920, av1: 'av01.0.08M.10', h264: 'avc1.640028' },
  { size: '1440p', width: 2560, av1: 'av01.0.12M.10', h264: 'avc1.640032' },
] as const;

export type VideoSize = (typeof VERSIONS)[number]['size'];

const LARGEST = VERSIONS[2];

/** Najmniejsza wersja, której nie trzeba powiększać, a gdy żadna nie wystarcza, największa. */
export function pickVideoSize(cssWidth: number, pixelRatio: number): VideoSize {
  const needed = cssWidth * pixelRatio;
  return (VERSIONS.find(({ width }) => width >= needed) ?? LARGEST).size;
}

/** Przeglądarka bierze pierwszy plik, który umie odtworzyć. */
export function videoFiles(size: VideoSize) {
  const { av1, h264 } = VERSIONS.find((version) => version.size === size) ?? LARGEST;
  return {
    poster: `/video/poster-${size}.webp`,
    sources: [
      { src: `/video/game-${size}.av1.mp4`, type: `video/mp4; codecs="${av1}"` },
      { src: `/video/game-${size}.h264.mp4`, type: `video/mp4; codecs="${h264}"` },
    ],
  };
}

/**
 * Ten sam wybór dla kadru, ale zapisany jako `<source media>`: kadr ma być widoczny, zanim ruszy
 * JavaScript. Wygrywa pierwszy pasujący, więc największy nie ma granicy gęstości.
 */
export function posterSources(cssWidth: number, visible: string) {
  return VERSIONS.map(({ size, width }) => ({
    srcSet: videoFiles(size).poster,
    media:
      size === LARGEST.size ? visible : `${visible} and (max-resolution: ${width / cssWidth}dppx)`,
  }));
}
