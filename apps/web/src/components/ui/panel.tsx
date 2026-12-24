import { type ComponentProps, type ReactNode, useId } from 'react';
import { SnowCap } from './snow-cap';

type PanelProps = Omit<ComponentProps<'section'>, 'title'> & {
  title: ReactNode;
  headingLevel?: 2 | 3;
};

/** Mała tabliczka na treść, która jest stale na ekranie. Coś, co się otwiera, to `GameWindow`. */
export function Panel({ title, headingLevel = 2, className = '', children, ...rest }: PanelProps) {
  const titleId = useId();
  const Heading = `h${headingLevel}` as const;

  return (
    <section {...rest} aria-labelledby={titleId} className={`ui-panel ${className}`}>
      <Heading id={titleId} className="ui-panel-title">
        {title}
      </Heading>
      <div className="ui-panel-body">{children}</div>
      <SnowCap />
    </section>
  );
}
