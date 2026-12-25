import { describe, expect, it } from 'vitest';
import { EFFECTS, MAX_VOICES, PEAKS, SOUND_IDS, WORK_SOUNDS } from '../sound-ids';
import { type Channel, peakOf } from './dsp';
import { LOOP_SECONDS } from './music';
import { renderSound } from './render';

const sounds = Object.fromEntries(SOUND_IDS.map((id) => [id, renderSound(id)]));
const soundOf = (id: string) => {
  const sound = sounds[id];
  if (!sound) throw new Error(`Brak dźwięku ${id}`);
  return sound;
};
const channelsOf = (id: string) => soundOf(id).variants.flat();
const musicChannels = () => channelsOf('music') as [Channel, Channel];

const average = (channel: Channel) => channel.reduce((sum, x) => sum + x, 0) / channel.length;
const rms = (samples: Channel) =>
  Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);

/** -3 dBFS: zapas na przeliczanie próbkowania w przeglądarce. */
const LIMIT = 10 ** (-3 / 20);

describe('poziomy', () => {
  it.each(SOUND_IDS)('%s: każda odmiana ma szczyt z tabeli i same skończone próbki', (id) => {
    for (const channels of soundOf(id).variants) {
      expect(channels.every((channel) => channel.every(Number.isFinite))).toBe(true);
      expect(peakOf(channels)).toBeCloseTo(PEAKS[id], 4);
      for (const channel of channels) expect(Math.abs(average(channel))).toBeLessThan(0.002);
    }
  });

  it('wszystko naraz, szczyt na szczycie, zostaje poniżej -3 dBFS', () => {
    const loudest = (ids: readonly string[]) =>
      Math.max(...ids.map((id) => peakOf(channelsOf(id))));
    const sum =
      loudest(['music']) +
      MAX_VOICES.work * loudest(WORK_SOUNDS) +
      MAX_VOICES.click * loudest(['click']);
    expect(sum).toBeLessThan(LIMIT);
  });

  it('muzyka jest cichsza od pracy, a kliknięcie od każdej pracy', () => {
    for (const id of WORK_SOUNDS) {
      expect(PEAKS[id]).toBeGreaterThan(PEAKS.music);
      expect(PEAKS[id]).toBeGreaterThan(PEAKS.click);
    }
  });
});

describe('efekty', () => {
  it.each(EFFECTS)('%s: zaczyna się i kończy ciszą, więc nie trzaska', (id) => {
    for (const channel of channelsOf(id)) {
      expect(channel[0]).toBeCloseTo(0, 6);
      expect(channel.at(-1)).toBeCloseTo(0, 6);
    }
  });

  it.each(EFFECTS)('%s: odmiany się różnią, a każda jest powtarzalna', (id) => {
    const { variants } = soundOf(id);
    expect(variants.length).toBeGreaterThan(1);
    expect(new Set(variants.map(([channel]) => channel?.join())).size).toBe(variants.length);
    expect(renderSound(id).variants).toEqual(variants);
  });
});

describe('pętla muzyki', () => {
  it('jest stereo i trwa prawie dwie minuty', () => {
    const { rate, variants } = soundOf('music');
    expect(variants).toHaveLength(1);
    expect(variants[0]).toHaveLength(2);
    expect(LOOP_SECONDS).toBeGreaterThan(110);
    expect((variants[0]?.[0]?.length ?? 0) / rate).toBeCloseTo(LOOP_SECONDS, 3);
  });

  it('na szwie nie ma skoku większego niż w środku utworu', () => {
    for (const channel of musicChannels()) {
      let largest = 0;
      for (let i = 1; i < channel.length; i++) {
        largest = Math.max(largest, Math.abs((channel[i] ?? 0) - (channel[i - 1] ?? 0)));
      }
      expect(Math.abs((channel[0] ?? 0) - (channel.at(-1) ?? 0))).toBeLessThanOrEqual(largest);
    }
  });

  it('nigdzie nie cichnie do zera, także na szwie', () => {
    const { rate } = soundOf('music');
    for (const channel of musicChannels()) {
      const whole = rms(channel);
      for (let at = 0; at + rate <= channel.length; at += rate) {
        expect(rms(channel.subarray(at, at + rate))).toBeGreaterThan(whole / 4);
      }
    }
  });
});
