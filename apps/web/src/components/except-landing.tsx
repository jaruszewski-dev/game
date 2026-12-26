'use client';

import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/** Treść wspólna dla wszystkich stron poza główną, która ma ją we własnym nagłówku. */
export function ExceptLanding({ children }: { children: ReactNode }) {
  return usePathname() === '/' ? null : children;
}
