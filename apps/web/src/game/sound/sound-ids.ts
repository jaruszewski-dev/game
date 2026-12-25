/** Dźwięki pracy postaci: w rytm uderzeń i zamachów z `character/animations.ts`. */
export const WORK_SOUNDS = ['mow', 'chop', 'till', 'sow', 'harvest'] as const;
export type WorkSound = (typeof WORK_SOUNDS)[number];

export const EFFECTS = [...WORK_SOUNDS, 'click'] as const;
export type EffectId = (typeof EFFECTS)[number];

export type SoundId = EffectId | 'music';
export const SOUND_IDS: readonly SoundId[] = [...EFFECTS, 'music'];

/**
 * Najwyższa próbka każdego dźwięku. Bez kompresora, więc głośność zależy tylko od tej tabeli:
 * suma wszystkiego, co może zabrzmieć naraz (`MAX_VOICES`), musi zostać poniżej 1.
 */
export const PEAKS: Readonly<Record<SoundId, number>> = {
  mow: 0.2,
  chop: 0.3,
  till: 0.3,
  sow: 0.18,
  harvest: 0.24,
  click: 0.12,
  music: 0.12,
};

/** Ile dźwięków jednego rodzaju gra naraz. Nadmiarowe są pomijane. */
export const MAX_VOICES = { work: 1, click: 2 } as const;
