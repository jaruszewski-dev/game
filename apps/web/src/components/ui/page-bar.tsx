import type { ReactNode } from 'react';

type PageBarProps = {
  as: 'header' | 'footer';
  /** Pierwszy element staje z lewej, drugi z prawej. */
  children: ReactNode;
};

/** Pasek na całą szerokość okna, z treścią w szerokości strony. Nagłówek zostaje przy przewijaniu. */
export function PageBar({ as: Bar, children }: PageBarProps) {
  return (
    <Bar className="ui-page-bar">
      <div className="ui-page-bar-content ui-container">{children}</div>
    </Bar>
  );
}
