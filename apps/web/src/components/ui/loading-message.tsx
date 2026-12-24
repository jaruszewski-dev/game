import type { ReactNode } from 'react';
import { Icon } from './icon';
import { SnowCap } from './snow-cap';

/** Czekanie na cały ekran lub okno. Gdy znamy postęp, lepszy jest `ProgressBar`. */
export function LoadingMessage({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="ui-loading">
      <span className="ui-loading-icon">
        <Icon name="snowflake" size={34} />
      </span>
      <p className="ui-loading-text">{children}</p>
      <SnowCap />
    </div>
  );
}
