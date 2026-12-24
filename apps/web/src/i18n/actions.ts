'use server';

import { setUserLocale } from '@osada/db';
import { cookies } from 'next/headers';
import { withSafeErrors } from '../auth/safe-error';
import { getDb, getSession } from '../auth/server';
import { isLocale, LOCALE_COOKIE, LOCALE_COOKIE_OPTIONS } from './locale';

export async function setLocale(formData: FormData): Promise<void> {
  const locale = formData.get('locale');
  if (!isLocale(locale)) return;

  const cookieStore = await cookies();
  cookieStore.set(LOCALE_COOKIE, locale, LOCALE_COOKIE_OPTIONS);

  const session = await getSession();
  if (session) {
    await withSafeErrors(() => setUserLocale(getDb(), session.user.id, locale));
  }
}
