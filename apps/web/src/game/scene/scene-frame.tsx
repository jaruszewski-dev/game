'use client';

import type { ReactNode } from 'react';
import { useMediaQuery } from '../../hooks/use-media-query';
import { PALETTE } from './palette';

/** Poniżej progu z `MinWidthGate` scena w ogóle nie powstaje, zamiast działać w ukryciu. */
export function SceneFrame({ children }: { children: ReactNode }) {
  const wideEnough = useMediaQuery('(min-width: 1280px)');

  return (
    <div className="fixed inset-0" style={{ backgroundColor: PALETTE.skyHorizon }}>
      {wideEnough && children}
    </div>
  );
}
