import type { SoundId } from './sound-ids';
import { renderSound } from './synth/render';

/** Liczy próbki poza głównym wątkiem, żeby gra się nie zacinała. */
self.onmessage = ({ data: id }: MessageEvent<SoundId>) => {
  const sound = renderSound(id);
  const transfer = sound.variants.flatMap((channels) => channels.map(({ buffer }) => buffer));
  self.postMessage({ id, sound }, { transfer });
};
