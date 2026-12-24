import { type ComponentProps, useId } from 'react';
import { Field, type FieldProps, fieldControlProps } from './field';

type RangeFieldProps = Omit<ComponentProps<'input'>, 'id' | 'type'> & FieldProps;

/** Natywny suwak: strzałki, Home i End działają same. Tło toru można podać w `--range-track`. */
export function RangeField({ label, hint, error, ...rest }: RangeFieldProps) {
  const id = useId();

  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <input
        {...rest}
        {...fieldControlProps(id, { hint, error })}
        type="range"
        className="ui-range"
      />
    </Field>
  );
}
