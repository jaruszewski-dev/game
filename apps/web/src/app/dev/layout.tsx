import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

// Read the flag per request: a static build would freeze the answer.
export const dynamic = 'force-dynamic';

/** Preview pages exist in `pnpm dev` and in e2e runs (DEV_PREVIEW=1), never in production. */
export default function DevLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === 'production' && process.env.DEV_PREVIEW !== '1') {
    notFound();
  }
  return children;
}
