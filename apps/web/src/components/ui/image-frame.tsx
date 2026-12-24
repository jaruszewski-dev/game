import Image from 'next/image';
import type { ComponentProps, ReactNode } from 'react';
import { SnowCap } from './snow-cap';

type Picture =
  | { src: string; alt: string; sizes: string; drawing?: never }
  /** Rysunek zamiast pliku, np. z ikon zestawu. Jest ozdobą: treść niesie podpis. */
  | { drawing: ReactNode; src?: never; alt?: never; sizes?: never };

type ImageFrameProps = Picture & {
  /** Numer na emaliowanym krążku w rogu. */
  badge?: ReactNode;
  /** Podpis na tabliczce pod obrazem. */
  children?: ReactNode;
};

function PictureArea({ src, alt, sizes, drawing, badge }: ImageFrameProps) {
  return (
    <span className="ui-image-frame-picture">
      {src === undefined ? (
        <span className="ui-image-frame-drawing">{drawing}</span>
      ) : (
        <Image src={src} alt={alt} sizes={sizes} fill />
      )}
      {badge && (
        <span className="ui-image-frame-badge" aria-hidden="true">
          {badge}
        </span>
      )}
    </span>
  );
}

/** Obraz 16:9 w blaszanej ramie. */
export function ImageFrame({ children, ...picture }: ImageFrameProps) {
  return (
    <figure className="ui-image-frame">
      <PictureArea {...picture} />
      {children && <figcaption className="ui-image-frame-caption">{children}</figcaption>}
      <SnowCap />
    </figure>
  );
}

type ImageFrameButtonProps = Omit<ComponentProps<'button'>, 'children'> & {
  src: string;
  alt: string;
  sizes: string;
  children: ReactNode;
};

/** Obraz do kliknięcia, z krótkim podpisem. */
export function ImageFrameButton({ src, alt, sizes, children, ...rest }: ImageFrameButtonProps) {
  return (
    <button
      aria-haspopup="dialog"
      {...rest}
      type="button"
      className="ui-image-frame ui-image-frame-button"
    >
      <PictureArea src={src} alt={alt} sizes={sizes} />
      <span className="ui-image-frame-caption">{children}</span>
      <SnowCap />
    </button>
  );
}
