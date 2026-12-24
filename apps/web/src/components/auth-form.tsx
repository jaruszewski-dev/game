'use client';

import { useTranslations } from 'next-intl';
import { useActionState } from 'react';
import { leaveTo, postAuth } from '../auth/client';
import type { AuthErrorKey } from '../auth/errors';
import { PASSWORD_MIN_LENGTH } from '../auth/password';
import { Button } from './ui/button';
import { ErrorMessage } from './ui/error-message';
import { TextField } from './ui/text-field';

type FormState = { email: string; error?: AuthErrorKey };

const EMAIL_ERRORS: AuthErrorKey[] = ['emailTaken', 'invalidEmail'];
const PASSWORD_ERRORS: AuthErrorKey[] = ['passwordTooShort', 'passwordTooLong'];

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const t = useTranslations('auth');
  // Akcja zamiast onSubmit: React powtórzy wysłanie, które zdarzyło się przed hydracją.
  const [{ email, error }, submit, pending] = useActionState(send, { email: '' });

  async function send(_previous: FormState, formData: FormData): Promise<FormState> {
    const email = String(formData.get('email')).trim();
    const password = String(formData.get('password'));

    if (mode === 'register' && password.length < PASSWORD_MIN_LENGTH) {
      return { email, error: 'passwordTooShort' };
    }
    const error =
      mode === 'register'
        ? // Better Auth wymaga pola name; imię postaci gracz poda później.
          await postAuth('sign-up/email', { name: '', email, password })
        : await postAuth('sign-in/email', { email, password });
    return error ? { email, error } : leaveTo('/game');
  }

  const errorIn = (keys: AuthErrorKey[]) =>
    error && keys.includes(error) ? t(`errors.${error}`) : undefined;
  const emailError = errorIn(EMAIL_ERRORS);
  const passwordError = errorIn(PASSWORD_ERRORS);

  return (
    <form action={submit} noValidate className="flex flex-col gap-5">
      {error && !emailError && !passwordError ? (
        // Zamiast powitania, żeby okno z błędem mieściło się w 720 px.
        <ErrorMessage title={t('errorTitle')}>{t(`errors.${error}`)}</ErrorMessage>
      ) : (
        <p>{t(`${mode}.text`)}</p>
      )}
      <TextField
        label={t('email')}
        icon="mail"
        type="email"
        name="email"
        autoComplete="username"
        placeholder={t('emailPlaceholder')}
        defaultValue={email}
        error={emailError}
      />
      <TextField
        label={t('password')}
        icon="lock"
        type="password"
        name="password"
        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
        hint={mode === 'register' ? t('passwordHint') : undefined}
        error={passwordError}
      />
      <div className="mt-2 flex justify-center">
        <Button type="submit" size="lg" disabled={pending}>
          {t(`${mode}.submit`)}
        </Button>
      </div>
    </form>
  );
}
