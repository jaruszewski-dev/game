import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { messages } from '../../messages';
import { galleryItems } from './gallery-items';

const PUBLIC = join(import.meta.dirname, '../../../public');

/** Wartość tłumaczenia pod pełnym kluczem z kropkami, np. `crops.wheat`. */
const translate = (locale: 'pl' | 'en', key: string) =>
  key
    .split('.')
    .reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], messages[locale]);

describe.each(['pl', 'en'] as const)('galleryItems: %s', (locale) => {
  const items = galleryItems(locale);
  const sources = items.map(({ src }) => src);

  it('ma sześć obrazów, a kreator w swoim języku', () => {
    expect([...sources].sort()).toEqual(
      [
        '/gallery/clearing.webp',
        `/gallery/creator.${locale}.webp`,
        '/gallery/crops.webp',
        '/gallery/harvest.webp',
        '/gallery/settlement.webp',
        '/gallery/sowing.webp',
      ].sort(),
    );
  });

  it('każdy plik istnieje', () => {
    expect(sources.filter((src) => !existsSync(join(PUBLIC, src)))).toEqual([]);
  });

  it('każdy obraz ma własny opis', () => {
    const descriptions = items.map(({ altKey }) => translate(locale, altKey));
    expect(descriptions.filter((text) => typeof text !== 'string' || text.trim() === '')).toEqual(
      [],
    );
    expect(new Set(descriptions).size).toBe(items.length);
  });
});

describe('galleryItems: oba języki', () => {
  it('mają te same obrazy w tej samej kolejności, a opisy są przetłumaczone', () => {
    const keys = galleryItems('pl').map(({ altKey }) => altKey);
    expect(galleryItems('en').map(({ altKey }) => altKey)).toEqual(keys);
    expect(keys.filter((key) => translate('pl', key) === translate('en', key))).toEqual([]);
  });
});
