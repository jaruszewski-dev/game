import { type ComponentProps, type ReactNode, useId } from 'react';
import { Button } from './button';
import { SnowCap } from './snow-cap';

type GameWindowProps = Omit<ComponentProps<'section'>, 'title'> & {
  title: ReactNode;
  headingLevel?: 1 | 2 | 3;
  /** Przyciski na dole okna. */
  footer?: ReactNode;
} & ({ onClose: () => void; closeLabel: string } | { onClose?: never; closeLabel?: never });

export function GameWindow({
  title,
  headingLevel = 2,
  footer,
  onClose,
  closeLabel,
  className = '',
  children,
  ...rest
}: GameWindowProps) {
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;

  return (
    <section {...rest} aria-labelledby={titleId} className={`ui-window ${className}`}>
      <header className="ui-window-header">
        <Heading id={titleId} className="ui-window-title">
          {title}
        </Heading>
        {onClose && (
          <Button
            variant="secondary"
            size="sm"
            icon="close"
            aria-label={closeLabel}
            onClick={onClose}
          />
        )}
      </header>
      <div className="ui-window-body">{children}</div>
      {footer && <footer className="ui-window-footer">{footer}</footer>}
      <SnowCap size="lg" />
    </section>
  );
}
