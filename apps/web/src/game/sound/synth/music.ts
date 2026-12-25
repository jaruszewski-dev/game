import { createRandom } from '../../models/random';
import { PEAKS } from '../sound-ids';
import { type Channel, normalize, silence, TURN } from './dsp';

/** Muzyka nie ma nic powyżej kilku kHz, więc niższe próbkowanie oszczędza połowę pamięci. */
export const MUSIC_RATE = 24_000;

const BEAT = 60 / 66;
const BAR = BEAT * 4;

/**
 * Utwór własny: 32 takty na 4/4, e-moll przechodzące w G-dur. Kolumny: bas, akord, melodia
 * dzwonków jako `ćwierćnuta:dźwięk`. Puste takty melodii to oddech, żeby pętla nie męczyła.
 */
const SCORE: readonly (readonly [bass: string, chord: string, melody: string])[] = [
  ['E2', 'G3 B3 F#4', ''],
  ['C3', 'G3 B3 E4', '1:B4 2.5:D5'],
  ['G2', 'G3 B3 D4', '0:A4'],
  ['D3', 'F#3 A3 E4', ''],
  ['E2', 'G3 B3 D4', '0.5:G4 2:B4 3:F#5'],
  ['C3', 'E3 G3 D4', '1:E5'],
  ['A2', 'G3 C4 E4', '2:C5 3.5:B4'],
  ['B2', 'F#3 A3 D4', '1.5:A4'],

  ['C3', 'E3 B3 D4', '0:G5 1.5:D5'],
  ['D3', 'F#3 A3 E4', '1:E5 3:A4'],
  ['B2', 'F#3 A3 D4', ''],
  ['E2', 'G3 B3 F#4', '0.5:B4 2:G5 3.5:E5'],
  ['A2', 'E3 G3 C4', '1:C5'],
  ['D3', 'F#3 C4 E4', '0:D5 2.5:F#4'],
  ['G2', 'D3 B3 A4', '1:G4'],
  ['G2', 'D3 B3 F#4', ''],

  ['E2', 'E3 B3 G4', ''],
  ['A2', 'E3 C4 G4', '2:E5'],
  ['F3', 'E3 A3 C4', '0:C5 2:A4'],
  ['C3', 'E3 G3 D4', ''],
  ['A2', 'E3 G3 B3', '0.5:D5 2.5:G4'],
  ['B2', 'F#3 A3 D4', '1:F#4 3:A4'],
  ['C3', 'E3 G3 B3', '1.5:B4'],
  ['D3', 'G3 A3 D4', ''],

  ['C3', 'G3 B3 E4', '0:E5 1:B4 3:G5'],
  ['B2', 'G3 B3 D4', '1.5:D5'],
  ['A2', 'G3 C4 E4', '0:A4 2.5:C5'],
  ['E2', 'G3 B3 D4', '1:B4'],
  ['C3', 'E3 G3 D4', '0.5:E5 3:D5'],
  ['D3', 'F#3 A3 E4', '2:F#4'],
  ['E2', 'G3 B3 E4', '0:G4'],
  ['B2', 'F#3 A3 D4', ''],
];

/** Głośność akompaniamentu w kolejnych ośmiu taktach: utwór trochę oddycha. */
const SECTIONS = [0.7, 1.15, 0.5, 1];

/** Kolejność dźwięków akordu w cichym akompaniamencie; `-` to pauza, krok to ósemka. */
const PLUCKS = ['0-1-2-1-', '0--12---', '-0-2-1--', '0-2--1--'];

export const LOOP_SECONDS = BAR * SCORE.length;

const STEPS: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

function frequency(note: string): number {
  const [, letter = '', sharp, octave] = /^([A-G])(#?)(\d)$/.exec(note) ?? [];
  const step = STEPS[letter];
  if (step === undefined) throw new Error(`Zła nuta: ${note}`);
  return 440 * 2 ** ((step + (sharp ? 1 : 0) - 9) / 12 + Number(octave) - 4);
}

type Tone = {
  at: number;
  freq: number;
  gain: number;
  /** -1 z lewej, 1 z prawej. */
  pan: number;
  attack: number;
  /** Po narastaniu: cichnięcie jak w dzwonku albo trzymanie i łagodny koniec. */
  shape: { decay: number } | { hold: number; release: number };
};

/** Dodaje sinus. Koniec wychodzący za pętlę trafia na jej początek, dlatego szwu nie słychać. */
function addTone([left, right]: readonly [Channel, Channel], tone: Tone): void {
  const { at, freq, gain, pan, attack, shape } = tone;
  const size = left.length;
  const seconds = attack + ('decay' in shape ? shape.decay * 7 : shape.hold + shape.release);
  const count = Math.round(seconds * MUSIC_RATE);
  const start = Math.round(at * MUSIC_RATE) + size;
  const toLeft = gain * Math.cos(((pan + 1) * Math.PI) / 4);
  const toRight = gain * Math.sin(((pan + 1) * Math.PI) / 4);

  // Sinus i wygaszanie liczone z poprzedniej próbki: kilka razy szybciej niż `Math.sin`.
  const turn = (TURN * freq) / MUSIC_RATE;
  const step = 2 * Math.cos(turn);
  let [before, wave] = [-Math.sin(turn), 0];
  const fade = 'decay' in shape ? Math.exp(-1 / (shape.decay * MUSIC_RATE)) : 1;
  let level = 1;
  for (let n = 0; n < count; n++) {
    const t = n / MUSIC_RATE;
    let volume = level;
    if (t < attack) volume = 0.5 - 0.5 * Math.cos((Math.PI * t) / attack);
    else if ('decay' in shape) level *= fade;
    else if (t > attack + shape.hold) {
      volume = 0.5 + 0.5 * Math.cos((Math.PI * (t - attack - shape.hold)) / shape.release);
    }
    const i = (start + n) % size;
    left[i] = (left[i] ?? 0) + wave * volume * toLeft;
    right[i] = (right[i] ?? 0) + wave * volume * toRight;
    const next = step * wave - before;
    before = wave;
    wave = next;
  }
}

/** Pogłos Schroedera: równoległe echa z przytłumioną górą, potem dwa rozmycia. */
function reverb(input: Channel, delays: readonly number[]): Channel {
  const out = silence(input.length / MUSIC_RATE, MUSIC_RATE);
  const lineOf = (ms: number) => ({
    data: new Float32Array(Math.round((ms / 1000) * MUSIC_RATE)),
    at: 0,
    damped: 0,
  });
  const combs = delays.map((ms) => ({
    ...lineOf(ms),
    // Pogłos cichnie o 60 dB w 2,6 s.
    feedback: 10 ** ((-3 * ms) / 2600),
  }));
  const blurs = [5.3, 1.9].map(lineOf);
  // Rozbieg na końcówce pętli: pogłos na jej początku pochodzi wtedy z jej końca.
  const warmUp = Math.min(MUSIC_RATE * 8, input.length);
  for (let n = -warmUp; n < input.length; n++) {
    const dry = input[n < 0 ? n + input.length : n] ?? 0;
    let wet = 0;
    for (const comb of combs) {
      const echo = comb.data[comb.at] ?? 0;
      comb.damped += (echo - comb.damped) * 0.55;
      comb.data[comb.at] = dry + comb.damped * comb.feedback;
      comb.at = (comb.at + 1) % comb.data.length;
      wet += echo / combs.length;
    }
    for (const blur of blurs) {
      const echo = blur.data[blur.at] ?? 0;
      const sum = wet + echo * 0.5;
      blur.data[blur.at] = sum;
      blur.at = (blur.at + 1) % blur.data.length;
      wet = echo - sum * 0.5;
    }
    if (n >= 0) out[n] = wet;
  }
  return out;
}

/** Jedna pętla, stereo. */
export function renderMusic(): Channel[] {
  const left = silence(LOOP_SECONDS, MUSIC_RATE);
  const right = silence(LOOP_SECONDS, MUSIC_RATE);
  const mix = [left, right] as const;
  const random = createRandom(22);
  /** Człowiek nie gra co do milisekundy. */
  const loose = () => random.between(0, 0.022);

  for (const [bar, [bass, chord, melody]] of SCORE.entries()) {
    const start = bar * BAR;
    const section = Math.floor(bar / 8);
    const lively = SECTIONS[section] ?? 1;
    const chordNotes = chord.split(' ').map(frequency);

    for (const [multiple, gain] of [
      [1, 0.13],
      [2, 0.05],
    ] as const) {
      addTone(mix, {
        at: start + loose(),
        freq: frequency(bass) * multiple,
        gain,
        pan: 0,
        attack: 0.06,
        shape: { decay: 1.3 },
      });
    }

    // Ciepłe tło: każdy dźwięk lekko rozstrojony między głośnikami, takty zachodzą na siebie.
    for (const freq of chordNotes) {
      for (const [multiple, gain] of [
        [1, 0.05],
        [2, 0.011],
        [3, 0.004],
      ] as const) {
        for (const side of [-1, 1]) {
          addTone(mix, {
            at: start,
            freq: freq * multiple * (1 + side * 0.0011),
            gain,
            pan: side * 0.7,
            attack: 1.5,
            shape: { hold: BAR - 1.5, release: 1.9 },
          });
        }
      }
    }

    const plucks = PLUCKS[(bar * 3 + section) % PLUCKS.length] ?? '';
    for (const [step, symbol] of [...plucks].entries()) {
      const freq = chordNotes[Number(symbol)];
      if (symbol === '-' || !freq) continue;
      const at = start + step * (BEAT / 2) + loose();
      const gain = random.between(0.045, 0.07) * lively;
      const pan = random.between(-0.45, -0.1);
      for (const [multiple, share, decay] of [
        [1, 1, 0.75],
        [2, 0.35, 0.4],
        [3, 0.12, 0.2],
      ] as const) {
        addTone(mix, {
          at,
          freq: freq * multiple,
          gain: gain * share,
          pan,
          attack: 0.005,
          shape: { decay },
        });
      }
    }

    for (const entry of melody.split(' ').filter(Boolean)) {
      const [beat = '', note = ''] = entry.split(':');
      const at = start + Number(beat) * BEAT + loose();
      const gain = random.between(0.095, 0.13);
      // Nieharmoniczne składowe robią z tonu pozytywkę.
      for (const [multiple, share, decay] of [
        [1, 1, 1.1],
        [2.01, 0.3, 0.6],
        [4.1, 0.1, 0.18],
      ] as const) {
        addTone(mix, {
          at,
          freq: frequency(note) * multiple,
          gain: gain * share,
          pan: 0.25,
          attack: 0.004,
          shape: { decay },
        });
      }
    }
  }

  const echoes = [reverb(left, [41.3, 47.9, 53.7, 60.1]), reverb(right, [42.7, 46.3, 55.9, 61.7])];
  for (const [side, channel] of mix.entries()) {
    const echo = echoes[side];
    for (let i = 0; i < channel.length; i++)
      channel[i] = (channel[i] ?? 0) + (echo?.[i] ?? 0) * 0.5;
  }
  normalize(mix, PEAKS.music);
  return [...mix];
}
