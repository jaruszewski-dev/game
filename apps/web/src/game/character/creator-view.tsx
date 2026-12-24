'use client';

import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { type FormEvent, useState } from 'react';
import { leaveTo } from '../../auth/client';
import { Button } from '../../components/ui/button';
import { ColorWheel } from '../../components/ui/color-wheel';
import { ErrorMessage } from '../../components/ui/error-message';
import { GameWindow } from '../../components/ui/game-window';
import { SelectField } from '../../components/ui/select-field';
import { SceneFrame } from '../scene/scene-frame';
import { type Appearance, GENDERS, type Gender, HAIRSTYLES, type Hairstyle } from './appearance';

const CreatorScene = dynamic(() => import('./creator-scene'), { ssr: false });

/** Po zapisie przechodzi do gry i się nie kończy; kończy się tylko wtedy, gdy zapis się nie udał. */
async function saveCharacter(appearance: Appearance): Promise<void> {
  const response = await fetch('/api/character', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(appearance),
  }).catch(() => undefined);
  // 409: postać powstała już w innej karcie i to ona zostaje.
  if (response?.status === 204 || response?.status === 409) return leaveTo('/game');
  if (response?.status === 401) return leaveTo('/login');
}

export function CreatorView() {
  const t = useTranslations('character');
  const [gender, setGender] = useState<Gender>('female');
  const [hairstyle, setHairstyle] = useState<Hairstyle>(HAIRSTYLES.female[0]);
  const [hairColor, setHairColor] = useState('#a4532a');
  const [backVisible, setBackVisible] = useState(false);
  const [status, setStatus] = useState<'editing' | 'saving' | 'failed'>('editing');
  const saving = status === 'saving';
  const appearance = { gender, hairstyle, hairColor } as Appearance;

  // `onSubmit` zamiast akcji: React powtórzyłby wysłanie sprzed hydracji z domyślnym wyglądem,
  // a wyboru nie da się cofnąć.
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    setStatus('saving');
    await saveCharacter(appearance);
    setStatus('failed');
  }

  return (
    <>
      <SceneFrame>
        <CreatorScene
          label={t('sceneLabel')}
          appearance={appearance}
          facing={backVisible ? Math.PI : 0}
        />
      </SceneFrame>
      <div className="pointer-events-none relative z-[1] flex min-h-screen items-center justify-end pt-[72px] pr-10 pb-8">
        <GameWindow title={t('title')} headingLevel={1} className="pointer-events-auto w-[500px]">
          <form onSubmit={submit} className="flex flex-col gap-4">
            {status === 'failed' ? (
              // Zamiast wstępu, żeby okno z błędem mieściło się w 720 px.
              <ErrorMessage title={t('errorTitle')}>{t('error')}</ErrorMessage>
            ) : (
              <p>{t('text')}</p>
            )}
            <div className="grid grid-cols-2 gap-4">
              <SelectField
                label={t('gender')}
                value={gender}
                disabled={saving}
                onChange={(event) => {
                  const next = event.target.value as Gender;
                  setGender(next);
                  setHairstyle(HAIRSTYLES[next][0]);
                }}
              >
                {GENDERS.map((id) => (
                  <option key={id} value={id}>
                    {t(`genders.${id}`)}
                  </option>
                ))}
              </SelectField>
              <SelectField
                label={t('hairstyle')}
                value={hairstyle}
                disabled={saving}
                onChange={(event) => setHairstyle(event.target.value as Hairstyle)}
              >
                {HAIRSTYLES[gender].map((id) => (
                  <option key={id} value={id}>
                    {t(`hairstyles.${id}`)}
                  </option>
                ))}
              </SelectField>
            </div>
            <ColorWheel
              label={t('hairColor')}
              labels={{
                hue: t('wheel.hue'),
                saturation: t('wheel.saturation'),
                brightness: t('wheel.brightness'),
              }}
              value={hairColor}
              onChange={setHairColor}
              disabled={saving}
            />
            <div className="mt-1 flex items-center justify-between gap-4">
              <Button variant="secondary" size="sm" onClick={() => setBackVisible(!backVisible)}>
                {t(backVisible ? 'showFront' : 'showBack')}
              </Button>
              <Button type="submit" disabled={saving}>
                {t('submit')}
              </Button>
            </div>
          </form>
        </GameWindow>
      </div>
    </>
  );
}
