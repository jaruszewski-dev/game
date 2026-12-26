import { getLocale, getTranslations } from 'next-intl/server';
import { setLocale } from '../i18n/actions';
import { LOCALES } from '../i18n/locale';
import { SnowCap } from './ui/snow-cap';

export async function LanguageSwitcher({ className = '' }: { className?: string }) {
  const activeLocale = await getLocale();
  const t = await getTranslations('languageSwitcher');

  return (
    <form action={setLocale} aria-label={t('label')} className={`ui-toggle ${className}`}>
      {LOCALES.map((locale) => (
        <button
          key={locale}
          type="submit"
          name="locale"
          value={locale}
          lang={locale}
          aria-pressed={locale === activeLocale}
          className="ui-toggle-option"
        >
          {t(locale)}
        </button>
      ))}
      <SnowCap />
    </form>
  );
}
