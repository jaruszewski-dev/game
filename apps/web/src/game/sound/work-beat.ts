import { beatOf, type CharacterAnimation } from '../character/animations';

/**
 * Pilnuje rytmu pracy. Dostaje te same klatki co animacja postaci, więc uderzenie widać i słychać
 * razem. Zwraca `true` w jednej klatce na cały zamach, niezależnie od liczby klatek.
 */
export function createWorkBeat() {
  let current: CharacterAnimation | null = null;
  let time = 0;

  return (animation: CharacterAnimation, delta: number): boolean => {
    if (animation !== current) {
      current = animation;
      time = 0;
    }
    const beat = beatOf(animation);
    if (!beat) return false;
    const { at, duration } = beat;
    const before = time;
    const after = before + delta;
    time = after % duration;
    // Po długiej przerwie, np. w ukrytej karcie, nie odgrywa zaległego uderzenia.
    if (delta >= duration) return false;
    return before <= at ? after > at : after > at + duration;
  };
}
