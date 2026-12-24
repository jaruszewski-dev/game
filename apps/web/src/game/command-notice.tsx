import { useTranslations } from 'next-intl';
import { Button } from '../components/ui/button';
import { ErrorMessage } from '../components/ui/error-message';
import { useFarm } from './farm-store';

/** Dlaczego komenda się nie udała albo że trwa ponawianie. */
export function CommandNotice() {
  const t = useTranslations();
  const retrying = useFarm(({ connection }) => connection === 'retrying');
  const notice = useFarm((state) => state.notice);
  const retryNow = useFarm((state) => state.retryNow);
  const dismissNotice = useFarm((state) => state.dismissNotice);
  const code = retrying ? 'NETWORK' : notice;
  if (!code) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-30 flex justify-center">
      {/* Klucz: nowy powód to nowy komunikat, więc czytnik ekranu go ogłosi. */}
      <div key={code} className="pointer-events-auto max-w-160">
        <ErrorMessage
          title={t(`errors.${code}`)}
          action={
            retrying ? (
              <Button variant="accent" size="sm" onClick={retryNow}>
                {t('game.tryNow')}
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                icon="close"
                aria-label={t('game.dismiss')}
                onClick={dismissNotice}
              />
            )
          }
        />
      </div>
    </div>
  );
}
