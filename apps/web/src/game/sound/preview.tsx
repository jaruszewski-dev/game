import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/button';
import { GameWindow } from '../../components/ui/game-window';
import { beatOf } from '../character/animations';
import { createGameAudio } from './game-audio';
import { SoundControls } from './sound-controls';
import { WORK_SOUNDS, type WorkSound } from './sound-ids';

/** Odsłuch wszystkich dźwięków przez ten sam kod, który gra w grze. */
export default function SoundPreview() {
  const t = useTranslations('soundPreview');
  const [audio] = useState(createGameAudio);
  const [repeat, setRepeat] = useState(false);
  const [work, setWork] = useState<WorkSound | null>(null);

  useEffect(() => audio.start(), [audio]);

  useEffect(() => {
    // Zbiór ma w grze tę samą animację co sianie.
    const beat = repeat && work && beatOf(work === 'harvest' ? 'sow' : work);
    if (!beat) return;
    const timer = setInterval(() => audio.play(work), beat.duration * 1000);
    return () => clearInterval(timer);
  }, [audio, repeat, work]);

  return (
    <GameWindow title={t('title')} headingLevel={1}>
      <div className="grid gap-6">
        <p>{t('hint')}</p>
        <SoundControls audio={audio} />
        <label className="flex items-center gap-2 font-semibold">
          <input
            type="checkbox"
            checked={repeat}
            onChange={(event) => setRepeat(event.target.checked)}
          />
          {t('repeat')}
        </label>
        <div className="flex flex-wrap gap-4">
          {WORK_SOUNDS.map((id) => (
            <Button
              key={id}
              variant={repeat && id === work ? 'accent' : 'primary'}
              onClick={() => {
                setWork(id);
                audio.play(id);
              }}
            >
              {t(`sounds.${id}`)}
            </Button>
          ))}
          {/* Bez obsługi: każdy przycisk sam klika. */}
          <Button variant="secondary">{t('sounds.click')}</Button>
        </div>
      </div>
    </GameWindow>
  );
}
