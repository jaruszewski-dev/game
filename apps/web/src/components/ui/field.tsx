import type { ReactNode } from 'react';
import { Icon } from './icon';

export type FieldProps = {
  label: ReactNode;
  hint?: ReactNode;
  /** Treść błędu; jej obecność przełącza pole w stan błędu. */
  error?: ReactNode;
};

/** Atrybuty łączące kontrolkę z podpowiedzią i błędem z `Field`. */
export function fieldControlProps(id: string, { hint, error }: Omit<FieldProps, 'label'>) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ');
  return {
    id,
    'aria-describedby': describedBy || undefined,
    'aria-invalid': error ? true : undefined,
  };
}

/** Wspólna oprawa pola tekstowego i listy wyboru: etykieta, podpowiedź, błąd. */
export function Field({
  id,
  label,
  hint,
  error,
  children,
}: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="ui-field">
      <label htmlFor={id} className="ui-field-label">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="ui-field-hint">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="ui-field-error" role="alert">
          <Icon name="alert" size={18} />
          {error}
        </p>
      )}
    </div>
  );
}
