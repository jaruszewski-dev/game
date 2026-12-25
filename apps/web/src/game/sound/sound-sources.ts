import type { SoundId } from './sound-ids';
import type { RenderedSound } from './synth/render';

/**
 * Wspólny interfejs dźwięku: odmiany, z których gra losuje.
 *
 * Podmiana na nagranie: w `createSoundSources` zamiast `synth` daj funkcję, która pobiera pliki
 * i zwraca wyniki `context.decodeAudioData`. Reszta gry się nie zmienia; nagranie ma tylko nie
 * przekraczać poziomu z `PEAKS`.
 */
export type SoundLoader = (context: BaseAudioContext) => Promise<AudioBuffer[]>;

export type SoundSources = {
  readonly loaders: Readonly<Record<SoundId, SoundLoader>>;
  dispose(): void;
};

export function createSoundSources(): SoundSources {
  const worker = new Worker(new URL('./synth.worker.ts', import.meta.url), { type: 'module' });
  const waiting = new Map<SoundId, (sound: RenderedSound) => void>();
  worker.onmessage = ({ data }: MessageEvent<{ id: SoundId; sound: RenderedSound }>) => {
    waiting.get(data.id)?.(data.sound);
    waiting.delete(data.id);
  };

  const synth =
    (id: SoundId): SoundLoader =>
    async (context) => {
      const { rate, variants } = await new Promise<RenderedSound>((resolve) => {
        waiting.set(id, resolve);
        worker.postMessage(id);
      });
      return variants.map((channels) => {
        const buffer = context.createBuffer(channels.length, channels[0]?.length ?? 0, rate);
        for (const [index, channel] of channels.entries()) buffer.copyToChannel(channel, index);
        return buffer;
      });
    };

  return {
    loaders: {
      mow: synth('mow'),
      chop: synth('chop'),
      till: synth('till'),
      sow: synth('sow'),
      harvest: synth('harvest'),
      click: synth('click'),
      music: synth('music'),
    },
    dispose: () => worker.terminate(),
  };
}
