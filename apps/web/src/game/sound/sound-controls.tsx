import { useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { useStore } from 'zustand';
import { Icon } from '../../components/ui/icon';
import { SnowCap } from '../../components/ui/snow-cap';
import { useMediaQuery } from '../../hooks/use-media-query';
import type { GameAudio } from './game-audio';

const CHANNELS = [
  { id: 'music', on: 'music', off: 'musicOff' },
  { id: 'effects', on: 'sound', off: 'soundOff' },
] as const;

/** Poniżej tej szerokości `MinWidthGate` ukrywa grę, ale jej nie odmontowuje. */
const GAME_VISIBLE = '(min-width: 1280px)';

/** Osobne wyłączniki muzyki i efektów. Dźwięk gra tylko wtedy, gdy je widać. */
export function SoundControls({ audio }: { audio: GameAudio }) {
  const t = useTranslations('sound');
  const settings = useStore(audio.settings);
  const visible = useMediaQuery(GAME_VISIBLE);

  useEffect(() => (visible ? audio.start() : undefined), [audio, visible]);

  return (
    // biome-ignore lint/a11y/useSemanticElements: `fieldset` nie jest potrzebny bez formularza
    <div role="group" aria-label={t('label')} className="ui-toggle w-max">
      {CHANNELS.map(({ id, on, off }) => (
        <button
          key={id}
          type="button"
          aria-label={t(id)}
          aria-pressed={settings[id]}
          title={t(id)}
          onClick={() => audio.toggle(id)}
          className="ui-toggle-option"
        >
          <Icon name={settings[id] ? on : off} size={20} />
        </button>
      ))}
      <SnowCap />
    </div>
  );
}
