import type { ComponentProps } from 'react';
import { Icon, type IconName } from './icon';
import { SnowCap } from './snow-cap';

type ButtonProps = ComponentProps<'button'> & {
  variant?: 'primary' | 'secondary' | 'accent';
  size?: 'sm' | 'md' | 'lg';
  icon?: IconName;
};

/** Bez `children` powstaje przycisk z samą ikoną: podaj wtedy `aria-label`. */
export function Button({
  variant = 'primary',
  size = 'md',
  icon,
  type = 'button',
  className = '',
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      {...rest}
      type={type}
      className={`ui-button ${className}`}
      data-variant={variant}
      data-size={size}
      data-icon-only={children ? undefined : ''}
    >
      <span className="ui-button-face">
        {icon && <Icon name={icon} size={size === 'sm' ? 16 : 22} />}
        {children && <span>{children}</span>}
      </span>
      <SnowCap />
    </button>
  );
}
