import type { Locale } from '../../i18n/locale';

const NAMES = ['settlement', 'clearing', 'sowing', 'crops', 'harvest', 'creator'] as const;

/** Obrazy galerii w kolejności na stronie. Kreator ma napisy, więc każdy język ma własny plik. */
export function galleryItems(locale: Locale) {
  return NAMES.map(
    (name) =>
      ({
        src: `/gallery/${name === 'creator' ? `creator.${locale}` : name}.webp`,
        titleKey: `home.gallery.${name}.title`,
        altKey: `home.gallery.${name}.alt`,
      }) as const,
  );
}
