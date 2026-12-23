import type { ReactNode } from 'react';
import { Icon } from './icon';
import { SnowCap } from './snow-cap';

type ErrorMessageProps = {
  title: ReactNode;
  children?: ReactNode;
  /** Np. przycisk „Spróbuj ponownie”. */
  action?: ReactNode;
};

/** Błąd całego formularza lub ekranu. Błąd jednego pola pokazuje samo pole (`error`). */
export function ErrorMessage({ title, children, action }: ErrorMessageProps) {
  return (
    <div role="alert" className="ui-error">
      <span className="ui-error-icon">
        <Icon name="alert" size={34} />
      </span>
      <div className="ui-error-content">
        <p className="ui-error-title">{title}</p>
        {children && <div>{children}</div>}
      </div>
      {action}
      <SnowCap />
    </div>
  );
}
