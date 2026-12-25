'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { QuantityField } from '../../../components/ui/quantity-field';

export function QuantityExample({ max, disabled }: { max: number; disabled?: boolean }) {
  const t = useTranslations('uiPreview.quantity');
  const [value, setValue] = useState(Math.min(5, max));

  return (
    <QuantityField
      label={t('label')}
      value={value}
      max={max}
      onChange={setValue}
      decreaseLabel={t('decrease')}
      increaseLabel={t('increase')}
      maxLabel={t('max')}
      disabled={disabled}
    />
  );
}
