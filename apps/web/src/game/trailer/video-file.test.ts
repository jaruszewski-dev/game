import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// Sprawdza gotowe pliki, bez ffprobe, bo w CI go nie ma.
const publicDir = fileURLToPath(new URL('../../../public', import.meta.url));

/** Limity ze specki. */
const VERSIONS = [
  { height: 720, maxBytes: 8_000_000 },
  { height: 1080, maxBytes: 12_000_000 },
  { height: 1440, maxBytes: 18_000_000 },
];
const FILMS = VERSIONS.flatMap(({ height, maxBytes }) => [
  { name: `game-${height}p.av1.mp4`, codec: 'av01', height, maxBytes },
  { name: `game-${height}p.h264.mp4`, codec: 'avc1', height, maxBytes },
]);

type Box = { type: string; body: Buffer };

/** Pudełka MP4: 4 bajty długości, 4 litery typu, treść. */
function boxes(data: Buffer): Box[] {
  const found: Box[] = [];
  for (let at = 0; at + 8 <= data.length; ) {
    let size = data.readUInt32BE(at);
    let header = 8;
    if (size === 1) {
      size = Number(data.readBigUInt64BE(at + 8));
      header = 16;
    } else if (size === 0) size = data.length - at;
    if (size < header) throw new Error(`Uszkodzone pudełko w bajcie ${at}`);
    found.push({
      type: data.toString('latin1', at + 4, at + 8),
      body: data.subarray(at + header, at + size),
    });
    at += size;
  }
  return found;
}

function all(data: Buffer, [type, ...rest]: readonly string[]): Buffer[] {
  if (!type) return [data];
  return boxes(data)
    .filter((box) => box.type === type)
    .flatMap(({ body }) => all(body, rest));
}

function one(data: Buffer, ...path: string[]): Buffer {
  const [found, ...others] = all(data, path);
  if (!found || others.length > 0) throw new Error(`Oczekiwano jednego ${path.join('/')}`);
  return found;
}

describe.each(FILMS)('wideo strony głównej: $name', ({ name, codec, height, maxBytes }) => {
  const video = readFileSync(`${publicDir}/video/${name}`);

  it('mieści się w limicie', () => {
    expect(video.length).toBeLessThanOrEqual(maxBytes);
  });

  it('trwa 25-30 s', () => {
    const header = one(video, 'moov', 'mvhd');
    const long = header[0] === 1;
    const scale = header.readUInt32BE(long ? 20 : 12);
    const duration = long ? Number(header.readBigUInt64BE(24)) : header.readUInt32BE(16);
    expect(duration / scale).toBeGreaterThanOrEqual(25);
    expect(duration / scale).toBeLessThanOrEqual(30);
  });

  it('ma tylko ścieżkę obrazu, bez dźwięku i napisów', () => {
    const handlers = all(video, ['moov', 'trak', 'mdia', 'hdlr']);
    expect(handlers.map((body) => body.toString('latin1', 8, 12))).toEqual(['vide']);
  });

  it('ma właściwy format i wymiary, rusza przed pobraniem całości', () => {
    const sample = one(video, 'moov', 'trak', 'mdia', 'minf', 'stbl', 'stsd');
    expect(sample.toString('latin1', 12, 16)).toBe(codec);
    const size = [sample.readUInt16BE(40), sample.readUInt16BE(42)];
    expect(size).toEqual([(height * 16) / 9, height]);
    const order = boxes(video).map(({ type }) => type);
    expect(order.indexOf('moov')).toBeLessThan(order.indexOf('mdat'));
  });
});

describe('obrazy strony głównej', () => {
  const gallery = readdirSync(`${publicDir}/gallery`);

  it('galeria ma 4-6 obrazów w każdym języku', () => {
    for (const other of ['.pl.', '.en.']) {
      const shown = gallery.filter((name) => !name.includes(other));
      expect(shown.length).toBeGreaterThanOrEqual(4);
      expect(shown.length).toBeLessThanOrEqual(6);
    }
  });

  const posters = VERSIONS.map(({ height }) => `video/poster-${height}p.webp`);

  it.each([...posters, ...gallery.map((name) => `gallery/${name}`)])(
    '%s jest lekkim plikiem WebP',
    (name) => {
      const path = `${publicDir}/${name}`;
      expect(readFileSync(path).toString('latin1', 8, 12)).toBe('WEBP');
      expect(statSync(path).size).toBeLessThan(400_000);
    },
  );
});
