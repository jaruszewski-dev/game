import { type ComponentProps, useId } from 'react';
import { Field, type FieldProps, fieldControlProps } from './field';
import { Icon, type IconName } from './icon';

type TextFieldProps = Omit<ComponentProps<'input'>, 'id'> & FieldProps & { icon?: IconName };

export function TextField({ label, hint, error, icon, ...rest }: TextFieldProps) {
  const id = useId();

  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <span className="ui-control-wrap">
        {icon && <Icon name={icon} size={20} />}
        <input
          type="text"
          {...rest}
          {...fieldControlProps(id, { hint, error })}
          className="ui-control"
        />
      </span>
    </Field>
  );
}
