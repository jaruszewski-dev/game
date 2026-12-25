import type { SoundId } from '../sound-ids';
import type { Channel } from './dsp';
import { EFFECT_RATE, renderEffect, VARIANTS } from './effects';
import { MUSIC_RATE, renderMusic } from './music';

/** Odmiany jednego dźwięku; gra losuje jedną z nich. */
export type RenderedSound = { rate: number; variants: Channel[][] };

/** Czyste liczenie próbek, bez Web Audio: działa w wątku pobocznym, w testach i w Node. */
export function renderSound(id: SoundId): RenderedSound {
  if (id === 'music') return { rate: MUSIC_RATE, variants: [renderMusic()] };
  return {
    rate: EFFECT_RATE,
    variants: Array.from({ length: VARIANTS }, (_, variant) => renderEffect(id, variant)),
  };
}
