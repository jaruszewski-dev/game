'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useState } from 'react';
import { Button } from '../../../components/ui/button';
import { Counter } from '../../../components/ui/counter';
import { ErrorMessage } from '../../../components/ui/error-message';
import { GameWindow } from '../../../components/ui/game-window';
import { ProgressBar } from '../../../components/ui/progress-bar';
import { SelectField } from '../../../components/ui/select-field';
import { TextField } from '../../../components/ui/text-field';

/** Działający przykład: tak zestaw wygląda razem na przyszłych ekranach. `children` to opcje listy. */
export function LiveExample({ children }: { children: ReactNode }) {
  const t = useTranslations('uiPreview');
  const [coins, setCoins] = useState(50);
  const [email, setEmail] = useState('');
  const [failed, setFailed] = useState(false);
  const [shopOpen, setShopOpen] = useState(true);
  const emailError = failed && !email.includes('@') ? t('field.emailError') : undefined;

  return (
    <section aria-label={t('sections.live')} className="flex min-h-[600px] flex-col gap-12">
      <div className="flex items-end gap-6">
        <Counter icon="coin" label={t('counter.coins')} value={coins} />
        <Counter icon="energy" label={t('counter.energy')} value={13} max={20} />
        <Counter icon="basket" label={t('counter.harvest')} value={4} />
      </div>

      <div className="grid grid-cols-2 items-start gap-14">
        <GameWindow title={t('window.login')}>
          <form
            noValidate
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              setFailed(true);
            }}
          >
            <p>{t('window.loginText')}</p>
            {failed && !emailError && (
              <ErrorMessage title={t('error.title')}>{t('error.text')}</ErrorMessage>
            )}
            <TextField
              label={t('field.email')}
              icon="mail"
              type="email"
              autoComplete="off"
              placeholder={t('field.emailPlaceholder')}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              error={emailError}
            />
            <TextField
              label={t('field.password')}
              icon="lock"
              type="password"
              autoComplete="off"
              hint={t('field.passwordHint')}
            />
            <div className="mt-2 flex justify-center">
              <Button type="submit" size="lg">
                {t('button.primary')}
              </Button>
            </div>
          </form>
        </GameWindow>

        {shopOpen ? (
          <GameWindow
            title={t('window.shop')}
            onClose={() => setShopOpen(false)}
            closeLabel={t('button.close')}
            footer={
              <Button variant="accent" icon="coin" onClick={() => setCoins(coins + 25)}>
                {t('button.addCoins')}
              </Button>
            }
          >
            <div className="flex flex-col gap-5">
              <p>{t('window.shopText')}</p>
              <SelectField label={t('field.crop')}>{children}</SelectField>
              <ProgressBar
                icon="clock"
                label={t('progress.growth')}
                value={coins % 100}
                valueText={`${coins % 100}%`}
              />
            </div>
          </GameWindow>
        ) : (
          <Button icon="seeds" onClick={() => setShopOpen(true)}>
            {t('window.shop')}
          </Button>
        )}
      </div>
    </section>
  );
}
