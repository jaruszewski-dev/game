import type { ReactNode } from 'react';
import { SnowCap } from './snow-cap';

/** Nagłówek na emaliowanej tablicy, dla części strony, które nie są oknem. */
export function SignHeading({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <div className="ui-sign-heading">
      <h2 id={id}>{children}</h2>
      <SnowCap />
    </div>
  );
}
