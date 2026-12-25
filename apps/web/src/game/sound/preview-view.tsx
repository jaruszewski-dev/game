'use client';

import dynamic from 'next/dynamic';

/** Tylko w przeglądarce: na serwerze nie ma zapisanych ustawień dźwięku. */
export const SoundPreview = dynamic(() => import('./preview'), { ssr: false });
