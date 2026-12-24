'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '../../../components/ui/button';
import { GameDialog } from '../../../components/ui/dialog';

export function DialogExample() {
  const t = useTranslations('uiPreview');
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('dialog.open')}</Button>
      {open && (
        <GameDialog
          title={t('dialog.title')}
          closeLabel={t('button.close')}
          onClose={() => setOpen(false)}
        >
          <p>{t('dialog.text')}</p>
        </GameDialog>
      )}
    </>
  );
}
