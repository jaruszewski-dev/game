import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { Icon, type IconName } from './icon';
import { SnowCap } from './snow-cap';

type ButtonLook = {
  variant?: 'primary' | 'secondary' | 'accent';
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
};

type LookProps = ButtonLook & { className?: string; children?: ReactNode };

/** Wspólny wygląd przycisku i linku-przycisku. */
function buttonLook({
  variant = 'primary',
  size = 'md',
  icon,
  className = '',
  children,
}: LookProps) {
  return {
    className: `ui-button ${className}`,
    'data-variant': variant,
    'data-size': size,
    'data-icon-only': children ? undefined : '',
    children: (
      <>
        <span className="ui-button-face">
          {icon && <Icon name={icon} size={size === 'sm' ? 16 : 22} />}
          {children && <span>{children}</span>}
        </span>
        <SnowCap />
      </>
    ),
  };
}

/** Bez `children` powstaje przycisk z samą ikoną: podaj wtedy `aria-label`. */
export function Button({
  variant,
  size,
  icon,
  type = 'button',
  className,
  children,
  ...rest
}: ComponentProps<'button'> & ButtonLook) {
  return (
    <button {...rest} type={type} {...buttonLook({ variant, size, icon, className, children })} />
  );
}

/** Przejście na inną stronę, które wygląda jak przycisk. */
export function ButtonLink({
  variant,
  size,
  icon,
  className,
  children,
  ...rest
}: ComponentProps<typeof Link> & ButtonLook) {
  return <Link {...rest} {...buttonLook({ variant, size, icon, className, children })} />;
}
