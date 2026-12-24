import { type ComponentProps, Fragment, type ReactNode } from 'react';
import { Button } from './button';
import { Icon, type IconName } from './icon';

type CostButtonProps = Omit<ComponentProps<typeof Button>, 'icon' | 'size' | 'title'> & {
  /** Druga, mniejsza linia, np. ile nasion ma gracz. */
  note?: ReactNode;
  /** `label` czyta tylko czytnik ekranu, np. „Energia”. */
  costs: readonly { icon: IconName; label: string; value: ReactNode }[];
};

/** Przycisk czynności na całą szerokość: nazwa po lewej, koszt po prawej. */
export function CostButton({ note, costs, className = '', children, ...rest }: CostButtonProps) {
  return (
    <Button {...rest} className={`ui-cost-button ${className}`}>
      {/* Spacje między elementami widzi tylko czytnik ekranu: bez nich sklei słowa. */}
      <span className="ui-cost-name">
        {children} {note && <span className="ui-cost-note">{note}</span>}
      </span>
      {costs.map(({ icon, label, value }) => (
        <Fragment key={label}>
          {' '}
          <span className="ui-cost">
            <Icon name={icon} size={20} />
            <span className="sr-only">{label}:</span> {value}
          </span>
        </Fragment>
      ))}
    </Button>
  );
}
