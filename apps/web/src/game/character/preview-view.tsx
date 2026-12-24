'use client';

import dynamic from 'next/dynamic';
import { useTranslations } from 'next-intl';
import { useId, useState } from 'react';
import { SceneFrame } from '../scene/scene-frame';
import { CHARACTER_ANIMATIONS, type CharacterAnimation } from './animations';
import { type Appearance, GENDERS, type Gender, HAIRSTYLES, type Hairstyle } from './appearance';

const PreviewScene = dynamic(() => import('./preview-scene'), { ssr: false });

/** Wartość to obrót postaci w radianach. */
const DIRECTIONS = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 } as const;
type Direction = keyof typeof DIRECTIONS;
const DIRECTION_IDS = Object.keys(DIRECTIONS) as Direction[];

type ChoiceProps<T extends string> = {
  legend: string;
  options: readonly T[];
  value: T;
  nameOf: (option: T) => string;
  onChange: (option: T) => void;
};

function Choice<T extends string>({ legend, options, value, nameOf, onChange }: ChoiceProps<T>) {
  const group = useId();
  return (
    <fieldset>
      <legend className="font-semibold text-sm">{legend}</legend>
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {options.map((option) => (
          <label key={option} className="flex cursor-pointer items-center gap-1 text-sm">
            <input
              type="radio"
              name={group}
              checked={option === value}
              onChange={() => onChange(option)}
            />
            {nameOf(option)}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function PreviewView() {
  const t = useTranslations('characterPreview');
  const tCharacter = useTranslations('character');
  const [gender, setGender] = useState<Gender>('female');
  const [hairstyle, setHairstyle] = useState<Hairstyle>(HAIRSTYLES.female[0]);
  const [hairColor, setHairColor] = useState('#a4532a');
  const [animation, setAnimation] = useState<CharacterAnimation>('idle');
  const [direction, setDirection] = useState<Direction>('south');

  return (
    <>
      <SceneFrame>
        <PreviewScene
          label={t('sceneLabel')}
          appearance={{ gender, hairstyle, hairColor } as Appearance}
          animation={animation}
          facing={DIRECTIONS[direction]}
        />
      </SceneFrame>
      <div className="fixed top-4 left-4 z-10 flex w-72 flex-col gap-3 rounded bg-white/85 px-4 py-3 text-slate-900">
        <div>
          <h1 className="font-bold text-lg">{t('title')}</h1>
          <p className="text-sm">{t('cameraHint')}</p>
        </div>
        <Choice
          legend={tCharacter('gender')}
          options={GENDERS}
          value={gender}
          nameOf={(id) => tCharacter(`genders.${id}`)}
          onChange={(next) => {
            setGender(next);
            setHairstyle(HAIRSTYLES[next][0]);
          }}
        />
        <Choice<Hairstyle>
          legend={tCharacter('hairstyle')}
          options={HAIRSTYLES[gender]}
          value={hairstyle}
          nameOf={(id) => tCharacter(`hairstyles.${id}`)}
          onChange={setHairstyle}
        />
        <label className="flex items-center gap-2 font-semibold text-sm">
          {tCharacter('hairColor')}
          <input
            type="color"
            value={hairColor}
            onChange={(event) => setHairColor(event.target.value)}
          />
        </label>
        <Choice
          legend={t('animation')}
          options={CHARACTER_ANIMATIONS}
          value={animation}
          nameOf={(id) => t(`animations.${id}`)}
          onChange={setAnimation}
        />
        <Choice
          legend={t('direction')}
          options={DIRECTION_IDS}
          value={direction}
          nameOf={(id) => t(`directions.${id}`)}
          onChange={setDirection}
        />
      </div>
    </>
  );
}
