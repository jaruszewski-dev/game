import { type ComponentProps, useId } from 'react';
import { Field, type FieldProps, fieldControlProps } from './field';

type SelectFieldProps = Omit<ComponentProps<'select'>, 'id' | 'multiple' | 'size'> & FieldProps;

/**
 * Natywna lista: klawiatura i czytniki działają same. Rozwiniętą listę maluje CSS
 * (`appearance: base-select`); przeglądarka bez tej funkcji pokaże własną.
 */
export function SelectField({ label, hint, error, children, ...rest }: SelectFieldProps) {
  const id = useId();

  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <select
        {...rest}
        {...fieldControlProps(id, { hint, error })}
        className="ui-control ui-select"
      >
        {children}
      </select>
    </Field>
  );
}
