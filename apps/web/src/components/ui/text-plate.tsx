import type { ReactNode } from 'react';

/** Jedno zdanie na kremowej tabliczce: czytelne niezależnie od tego, co pokazuje tło strony. */
export function TextPlate({ children }: { children: ReactNode }) {
  return <p className="ui-text-plate">{children}</p>;
}
