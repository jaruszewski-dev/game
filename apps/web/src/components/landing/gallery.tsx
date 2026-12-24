'use client';

import Image from 'next/image';
import { useState } from 'react';
import { GameDialog } from '../ui/dialog';
import { ImageFrameButton } from '../ui/image-frame';

type GalleryItem = { src: string; title: string; alt: string };

/** Pierwszy obraz jest duży, reszta go otacza; kliknięcie powiększa. */
export function Gallery({ items, closeLabel }: { items: GalleryItem[]; closeLabel: string }) {
  const [enlarged, setEnlarged] = useState<GalleryItem>();

  return (
    <>
      <ul className="grid grid-cols-3 gap-7">
        {items.map((item, index) => (
          <li key={item.src} className={index === 0 ? 'col-span-2 row-span-2' : ''}>
            <ImageFrameButton
              src={item.src}
              alt={item.alt}
              sizes={index === 0 ? '800px' : '400px'}
              onClick={() => setEnlarged(item)}
            >
              {item.title}
            </ImageFrameButton>
          </li>
        ))}
      </ul>
      {enlarged && (
        <GameDialog
          title={enlarged.title}
          closeLabel={closeLabel}
          onClose={() => setEnlarged(undefined)}
          className="ui-dialog-picture"
        >
          <Image
            src={enlarged.src}
            alt={enlarged.alt}
            width={1600}
            height={900}
            sizes="(min-width: 1600px) 1400px, 1080px"
            loading="eager"
          />
        </GameDialog>
      )}
    </>
  );
}
