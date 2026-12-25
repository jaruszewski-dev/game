import { describe, expect, it } from 'vitest';
import { beatOf, WORK_ANIMATIONS } from '../character/animations';
import { createWorkBeat } from './work-beat';

const beat = (name: (typeof WORK_ANIMATIONS)[number]) => {
  const found = beatOf(name);
  if (!found) throw new Error(`Brak rytmu: ${name}`);
  return found;
};

/** Chwile uderzeń przy stałej liczbie klatek na sekundę. */
function hits(animation: (typeof WORK_ANIMATIONS)[number], fps: number, seconds: number) {
  const workBeat = createWorkBeat();
  const times: number[] = [];
  for (let frame = 1; frame <= seconds * fps; frame++) {
    if (workBeat(animation, 1 / fps)) times.push(frame / fps);
  }
  return times;
}

describe('rytm pracy', () => {
  it.each(WORK_ANIMATIONS.flatMap((name) => [144, 60, 7].map((fps) => [name, fps] as const)))(
    '%s, %i kl./s: jedno uderzenie na cykl, najwyżej klatkę po obrazie',
    (name, fps) => {
      const { at, duration } = beat(name);
      const times = hits(name, fps, duration * 5);
      expect(times).toHaveLength(5);
      for (const [cycle, time] of times.entries()) {
        const late = time - (at + cycle * duration);
        expect(late).toBeGreaterThan(-1e-6);
        expect(late).toBeLessThan(1 / fps + 1e-6);
      }
    },
  );

  it.each(['idle', 'walk'] as const)('%s: cisza', (animation) => {
    const workBeat = createWorkBeat();
    expect(Array.from({ length: 300 }, () => workBeat(animation, 1 / 60))).not.toContain(true);
  });

  it('po drodze do następnego pola liczy cykl od początku', () => {
    const { at } = beat('chop');
    const workBeat = createWorkBeat();
    expect(workBeat('chop', at - 0.01)).toBe(false);
    expect(workBeat('walk', 0.5)).toBe(false);
    expect(workBeat('chop', at - 0.01)).toBe(false);
    expect(workBeat('chop', 0.02)).toBe(true);
  });

  it('po powrocie do ukrytej karty nie nadrabia uderzeń, tylko trzyma rytm', () => {
    const { at, duration } = beat('mow');
    const workBeat = createWorkBeat();
    expect(workBeat('mow', duration * 40 + at - 0.01)).toBe(false);
    expect(workBeat('mow', 0.02)).toBe(true);
  });
});
