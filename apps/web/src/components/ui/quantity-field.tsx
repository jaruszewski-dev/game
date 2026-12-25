'use client';

import type { ReactNode } from 'react';
import { Button } from './button';
import { RangeField } from './range-field';

type QuantityFieldProps = {
  label: ReactNode;
  value: number;
  /** Najmniej jest zawsze jedna sztuka. */
  max: number;
  onChange: (value: number) => void;
  decreaseLabel: string;
  increaseLabel: string;
  maxLabel: string;
  disabled?: boolean;
};

/** Liczba sztuk od 1 do `max`: suwak do dużych zmian, przyciski do dokładnych. */
export function QuantityField({
  label,
  value,
  max,
  onChange,
  decreaseLabel,
  increaseLabel,
  maxLabel,
  disabled = false,
}: QuantityFieldProps) {
  const atMin = value <= 1;
  const atMax = value >= max;

  return (
    <div className="ui-quantity">
      <Button
        variant="secondary"
        size="sm"
        icon="minus"
        aria-label={decreaseLabel}
        disabled={disabled || atMin}
        onClick={() => onChange(value - 1)}
      />
      <RangeField
        label={
          <>
            {label} {/* Czytnik podaje liczbę razem z suwakiem. */}
            <span className="ui-quantity-value" aria-hidden="true">
              {value}
            </span>
          </>
        }
        min={1}
        max={max}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
      <Button
        variant="secondary"
        size="sm"
        icon="plus"
        aria-label={increaseLabel}
        disabled={disabled || atMax}
        onClick={() => onChange(value + 1)}
      />
      <Button
        variant="secondary"
        size="sm"
        disabled={disabled || atMax}
        onClick={() => onChange(max)}
      >
        {maxLabel}
      </Button>
    </div>
  );
}
