import { type CSSProperties, type ReactNode, useId } from 'react';
import { Icon, type IconName } from './icon';
import { SnowCap } from './snow-cap';

type ProgressBarProps = {
  label: ReactNode;
  value: number;
  max?: number;
  /** Tekst na pasku, np. „12/20” albo „1:35”; czyta go też czytnik ekranu. */
  valueText?: string;
  icon?: IconName;
  tone?: 'mustard' | 'red' | 'frost';
  /** Wisi nad mapą, więc nazwa dostaje własne tło. */
  floating?: boolean;
  error?: boolean;
  disabled?: boolean;
};

export function ProgressBar({
  label,
  value,
  max = 100,
  valueText,
  icon,
  tone = 'mustard',
  floating = false,
  error = false,
  disabled = false,
}: ProgressBarProps) {
  const labelId = useId();
  const current = Math.min(Math.max(value, 0), max);
  const ratio = max > 0 ? current / max : 0;

  return (
    <div
      className="ui-progress"
      data-tone={tone}
      data-floating={floating || undefined}
      data-error={error || undefined}
      data-disabled={disabled || undefined}
    >
      <span id={labelId} className="ui-progress-label">
        {icon && <Icon name={icon} size={20} />}
        {label}
      </span>
      <div
        role="progressbar"
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={current}
        aria-valuetext={valueText}
        className="ui-progress-track"
      >
        <span
          className="ui-progress-fill"
          style={{ '--progress': ratio } as CSSProperties}
          aria-hidden="true"
        />
        {valueText && (
          <span className="ui-progress-value" aria-hidden="true">
            {valueText}
          </span>
        )}
        <SnowCap />
      </div>
    </div>
  );
}
