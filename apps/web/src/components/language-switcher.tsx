import { getLocale, getTranslations } from 'next-intl/server';
import { setLocale } from '../i18n/actions';
import { LOCALES } from '../i18n/locale';

export async function LanguageSwitcher() {
  const activeLocale = await getLocale();
  const t = await getTranslations('languageSwitcher');

  return (
    <form
      action={setLocale}
      aria-label={t('label')}
      className="absolute top-4 right-4 z-10 flex gap-2"
    >
      {LOCALES.map((locale) => (
        <button
          key={locale}
          type="submit"
          name="locale"
          value={locale}
          lang={locale}
          aria-pressed={locale === activeLocale}
          className="cursor-pointer rounded border bg-white/80 px-3 py-1 aria-pressed:font-bold"
        >
          {t(locale)}
        </button>
      ))}
    </form>
  );
}
