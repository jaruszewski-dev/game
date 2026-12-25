import { createRandom, type Random } from '../../models/random';
import { type EffectId, PEAKS } from '../sound-ids';
import { type Channel, ease, fadeEdges, grains, noise, normalize, silence, strike } from './dsp';

export const EFFECT_RATE = 44_100;
/** Odmiany różnią się ziarnem losowości, więc powtarzana praca nie brzmi jak jedno nagranie. */
export const VARIANTS = 4;

type Effect = {
  seconds: number;
  /** `at` 0 to chwila uderzenia albo początek zamachu. */
  play(out: Channel, random: Random): void;
};

const RATE = EFFECT_RATE;

const EFFECTS: Readonly<Record<EffectId, Effect>> = {
  /** Kosa: świst ostrza, a w środku zamachu trzask zmarzniętych źdźbeł. */
  mow: {
    seconds: 0.75,
    play(out, random) {
      const top = random.between(3000, 3800);
      noise(out, RATE, random, {
        at: 0,
        length: 0.7,
        width: 0.9,
        freq: (t) => 900 + (top - 900) * Math.sin(Math.PI * ease(t)),
        gain: (t) => ease(t / 0.45) * ease((1 - t) / 0.5),
      });
      grains(out, RATE, random, {
        from: 0.12,
        to: 0.52,
        count: 34,
        freq: [2200, 6500],
        gain: 2.6,
      });
      strike(out, RATE, { at: 0.2, gain: 0.02, freq: random.between(3100, 3300), decay: 0.09 });
    },
  },

  /** Siekiera: krótki trzask, drewniany stuk pnia i kilka drzazg. */
  chop: {
    seconds: 0.5,
    play(out, random) {
      const wood = random.between(0.93, 1.07);
      strike(out, RATE, { at: 0, gain: 0.75, freq: 88 * wood, decay: 0.055, bend: 1.7 });
      for (const [freq, gain, decay] of [
        [212, 0.6, 0.05],
        [437, 0.42, 0.034],
        [768, 0.26, 0.022],
        [1290, 0.14, 0.014],
      ] as const) {
        strike(out, RATE, {
          at: 0,
          gain,
          freq: freq * wood,
          decay: decay * random.between(0.9, 1.1),
        });
      }
      noise(out, RATE, random, {
        at: 0,
        length: 0.035,
        width: 1.4,
        freq: () => 2400,
        gain: (t) => 0.9 * Math.min(t * 30, 1) * Math.exp(-t * 5),
      });
      grains(out, RATE, random, { from: 0.05, to: 0.32, count: 9, freq: [1500, 4200], gain: 1.3 });
    },
  },

  /** Motyka: tępe uderzenie w ziemię, sypiące się grudki i ledwo słyszalny metal. */
  till: {
    seconds: 0.6,
    play(out, random) {
      const soil = random.between(0.92, 1.08);
      strike(out, RATE, { at: 0, gain: 0.8, freq: 68 * soil, decay: 0.06, bend: 1.9 });
      strike(out, RATE, { at: 0, gain: 0.3, freq: 148 * soil, decay: 0.035 });
      strike(out, RATE, { at: 0.002, gain: 0.035, freq: 2140 * soil, decay: 0.05 });
      noise(out, RATE, random, {
        at: 0,
        length: 0.22,
        width: 1.3,
        freq: (t) => 900 - 450 * t,
        gain: (t) => 0.9 * Math.min(t * 40, 1) * Math.exp(-t * 4.5) * (1 - t),
      });
      grains(out, RATE, random, {
        from: 0.04,
        to: 0.5,
        count: 26,
        freq: [500, 1900],
        gain: 2,
        size: 0.007,
      });
    },
  },

  /** Rzut ziarna: szelest rękawa i deszczyk drobnych stuknięć. */
  sow: {
    seconds: 0.65,
    play(out, random) {
      noise(out, RATE, random, {
        at: 0,
        length: 0.36,
        width: 1.2,
        freq: (t) => 700 + 700 * t,
        gain: (t) => 0.32 * Math.sin(Math.PI * t) ** 2,
      });
      grains(out, RATE, random, {
        from: 0.06,
        to: 0.6,
        count: 60,
        freq: [2400, 6200],
        gain: 2,
        size: 0.0022,
      });
    },
  },

  /** Zbiór: szelest liści, miękkie wyrwanie i plon wpadający do kosza. */
  harvest: {
    seconds: 0.65,
    play(out, random) {
      noise(out, RATE, random, {
        at: 0,
        length: 0.26,
        width: 1,
        freq: (t) => 2300 + 1500 * Math.sin(t * 9),
        gain: (t) => 0.55 * Math.sin(Math.PI * t) ** 2,
      });
      grains(out, RATE, random, { from: 0, to: 0.26, count: 18, freq: [2000, 5000], gain: 1.6 });
      const pitch = random.between(0.94, 1.06);
      strike(out, RATE, { at: 0.2, gain: 0.55, freq: 520 * pitch, decay: 0.035, bend: 0.5 });
      strike(out, RATE, { at: 0.4, gain: 0.42, freq: 165 * pitch, decay: 0.04, bend: 1.3 });
      grains(out, RATE, random, { from: 0.4, to: 0.5, count: 6, freq: [900, 2200], gain: 1 });
    },
  },

  /** Przycisk: ciche stuknięcie w emaliowaną blaszkę. */
  click: {
    seconds: 0.09,
    play(out, random) {
      const plate = random.between(0.97, 1.03);
      strike(out, RATE, { at: 0, gain: 0.5, freq: 420 * plate, decay: 0.012 });
      strike(out, RATE, { at: 0, gain: 0.32, freq: 1180 * plate, decay: 0.009 });
      strike(out, RATE, { at: 0, gain: 0.12, freq: 2470 * plate, decay: 0.006 });
    },
  },
};

/** Jedna odmiana efektu, mono. Te same argumenty dają zawsze te same próbki. */
export function renderEffect(id: EffectId, variant: number): Channel[] {
  const { seconds, play } = EFFECTS[id];
  const channel = silence(seconds, EFFECT_RATE);
  play(channel, createRandom(variant));
  fadeEdges(channel, EFFECT_RATE);
  normalize([channel], PEAKS[id]);
  return [channel];
}
