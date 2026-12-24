'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { ColorWheel } from '../../../components/ui/color-wheel';

export function ColorWheelExample({ disabled }: { disabled?: boolean }) {
  const t = useTranslations('uiPreview');
  const tWheel = useTranslations('character.wheel');
  const [color, setColor] = useState('#c8463a');

  return (
    <ColorWheel
      label={t('field.scarfColor')}
      labels={{
        hue: tWheel('hue'),
        saturation: tWheel('saturation'),
        brightness: tWheel('brightness'),
      }}
      value={color}
      onChange={setColor}
      disabled={disabled}
    />
  );
}
