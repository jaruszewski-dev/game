/**
 * Zapisuje dźwięki gry jako WAV do odsłuchu, bez uruchamiania gry:
 *
 *   pnpm --filter web export:audio <katalog>
 *
 * Powstaje jedna pętla muzyki i każda odmiana każdego efektu.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { join, resolve } from 'node:path';

// Kod gry importuje pliki bez rozszerzeń, a Node ich wymaga.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\..*\/[\w-]+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const { SOUND_IDS } = await import('../src/game/sound/sound-ids');
const { renderSound } = await import('../src/game/sound/synth/render');

const [target] = process.argv.slice(2);
if (!target) throw new Error('Podaj katalog: pnpm --filter web export:audio <katalog>');
// pnpm uruchamia skrypt w apps/web, a ścieżka dotyczy katalogu, z którego wołano pnpm.
const directory = resolve(process.env.INIT_CWD ?? '.', target);
mkdirSync(directory, { recursive: true });

function writeWav(name: string, channels: readonly Float32Array[], rate: number): void {
  const frames = channels[0]?.length ?? 0;
  const blockSize = channels.length * 2;
  const wav = Buffer.alloc(44 + frames * blockSize);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(channels.length, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * blockSize, 28);
  wav.writeUInt16LE(blockSize, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(frames * blockSize, 40);
  for (const [index, channel] of channels.entries()) {
    for (const [frame, sample] of channel.entries()) {
      wav.writeInt16LE(Math.round(sample * 32767), 44 + frame * blockSize + index * 2);
    }
  }
  writeFileSync(join(directory, `${name}.wav`), wav);
}

for (const id of SOUND_IDS) {
  const { rate, variants } = renderSound(id);
  for (const [index, channels] of variants.entries()) {
    writeWav(variants.length > 1 ? `${id}-${index + 1}` : id, channels, rate);
  }
}
