/**
 * Nagrywa wideo i obrazy strony głównej z modeli gry do `apps/web/public`.
 *
 *   pnpm --filter web record:video
 *
 * Potrzebuje ffmpeg w PATH i przeglądarki Playwrighta (`playwright install chromium`).
 * Sam uruchamia i zatrzymuje serwer. Zmienne:
 *   PORT=3000            port serwera
 *   VIDEO_ENCODER=nazwa  koder ffmpeg zamiast wybranego z listy, np. libopenh264
 *   KEEP_FRAMES=1        zostawia bezstratne klatki w node_modules/.cache/record-video
 *   SOFTWARE_GL=1        rysowanie bez karty graficznej (wielokrotnie wolniejsze)
 */
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Browser, chromium, type Page } from '@playwright/test';

const app = fileURLToPath(new URL('..', import.meta.url));
const publicDir = `${app}public`;
const workDir = `${app}node_modules/.cache/record-video`;
const port = Number(process.env.PORT || 3000);
const origin = `http://localhost:${port}`;

const VIDEO_FILE = `${publicDir}/video/game.mp4`;
/** Limit ze specki. */
const MAX_BYTES = 8_000_000;
const TARGET_BYTES = 7_850_000;
/**
 * Kodery od najlepszego i wysokość obrazu, którą mieszczą w limicie bez smużenia.
 * Wszystkie działają programowo.
 */
const ENCODERS: Readonly<Record<string, number>> = { libx264: 1080, libopenh264: 720 };
const LOCALES = ['pl', 'en'];

const ffmpeg = (args: readonly string[]) =>
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    cwd: workDir,
    stdio: ['ignore', 'inherit', 'inherit'],
  });

function chooseEncoder(): string {
  if (process.env.VIDEO_ENCODER) return process.env.VIDEO_ENCODER;
  const list = execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' });
  const found = Object.keys(ENCODERS).find((name) => list.includes(` ${name} `));
  if (!found)
    throw new Error(`ffmpeg nie ma żadnego kodera z listy: ${Object.keys(ENCODERS).join(', ')}`);
  return found;
}

async function startServer(): Promise<ChildProcess> {
  const server = spawn('pnpm', ['exec', 'next', 'dev', '--port', String(port)], {
    cwd: app,
    env: { ...process.env, BETTER_AUTH_URL: origin },
    stdio: ['ignore', 'ignore', 'inherit'],
    // Własna grupa procesów, żeby zatrzymać też procesy potomne Next.
    detached: true,
  });
  for (let attempt = 0; attempt < 120; attempt++) {
    // Zajęty port kończy nasz serwer, a odpowiadałby cudzy.
    if (server.exitCode !== null) throw new Error(`Serwer nie wystartował na porcie ${port}`);
    const ready = await fetch(`${origin}/dev/video`).then(
      (response) => response.ok,
      () => false,
    );
    if (ready && server.exitCode === null) return server;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  stopServer(server);
  throw new Error('Serwer nie odpowiada');
}

function stopServer({ pid, exitCode }: ChildProcess) {
  if (pid && exitCode === null) process.kill(-pid, 'SIGTERM');
}

const save = (path: string, base64: string) => writeFileSync(path, Buffer.from(base64, 'base64'));

async function recordFrames(page: Page, target: string): Promise<number> {
  const { frames, fps } = await page.evaluate(() => {
    if (!window.recorder) throw new Error('Brak sceny');
    return { frames: window.recorder.frames, fps: window.recorder.fps };
  });
  const encoder = spawn(
    'ffmpeg',
    // biome-ignore format: argumenty parami
    ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png',
      '-framerate', String(fps), '-i', '-', '-c:v', 'ffv1', '-g', '1', target],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const closed = once(encoder, 'close');
  for (let index = 0; index < frames; index++) {
    const image = await page.evaluate(
      (at) => window.recorder?.frame(at, { type: 'image/png' }) ?? '',
      index,
    );
    if (!encoder.stdin.write(Buffer.from(image, 'base64'))) await once(encoder.stdin, 'drain');
    if (index % 60 === 0) console.log(`klatka ${index}/${frames}`);
  }
  encoder.stdin.end();
  const [code] = await closed;
  if (code !== 0) throw new Error('ffmpeg nie zapisał klatek');
  return frames / fps;
}

function encodeOnce(source: string, encoder: string, bitrate: number) {
  const height = ENCODERS[encoder] ?? 720;
  // biome-ignore format: argumenty parami
  const common = [
    '-i', source, '-an', '-sn', '-dn',
    '-vf', `scale=-2:${height}:flags=lanczos+accurate_rnd:out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-c:v', encoder, '-b:v', String(Math.round(bitrate)), '-g', '300', '-profile:v', 'high',
    // Bez nazwy i ustawień kodera w pliku.
    '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact',
    '-metadata:s:v', 'encoder=',
  ];
  const colors = 'colour_primaries=1:transfer_characteristics=1:matrix_coefficients=1';
  // biome-ignore format: argumenty parami
  const output = [
    '-bsf:v', `filter_units=remove_types=6,h264_metadata=video_full_range_flag=0:${colors}`,
    '-movflags', '+faststart', VIDEO_FILE,
  ];
  if (encoder === 'libx264') {
    const quality = ['-preset', 'veryslow', '-tune', 'animation'];
    ffmpeg([...common, ...quality, '-pass', '1', '-f', 'null', '-']);
    ffmpeg([...common, ...quality, '-pass', '2', ...output]);
  } else if (encoder === 'libopenh264') {
    ffmpeg([...common, '-rc_mode', 'bitrate', ...output]);
  } else {
    ffmpeg([...common, ...output]);
  }
  const { size } = statSync(VIDEO_FILE);
  console.log(`${encoder}, ${height}p: ${(size / 1e6).toFixed(2)} MB`);
  return size;
}

/** Koder trafia w zadany rozmiar tylko w przybliżeniu, więc poprawiamy go po każdej próbie. */
function encodeVideo(source: string, seconds: number, encoder: string) {
  let bitrate = (TARGET_BYTES * 8) / seconds;
  let size = encodeOnce(source, encoder, bitrate);
  for (let attempt = 0; attempt < 5; attempt++) {
    if (size <= MAX_BYTES && size > MAX_BYTES * 0.96) return;
    bitrate *= TARGET_BYTES / size;
    size = encodeOnce(source, encoder, bitrate);
  }
  if (size > MAX_BYTES) throw new Error(`Nagranie nie mieści się w ${MAX_BYTES} bajtach`);
}

async function openStage(browser: Browser): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (error) => console.error(error.message));
  await page.goto(`${origin}/dev/video`);
  await page.waitForFunction(() => window.recorder, null, { timeout: 180_000 });
  return page;
}

async function recordStills(page: Page) {
  const webp = (quality: number) => ({ type: 'image/webp', quality }) as const;
  const poster = await page.evaluate((image) => window.recorder?.frame(0, image) ?? '', webp(0.8));
  save(`${publicDir}/video/poster.webp`, poster);
  const names = await page.evaluate(() => window.recorder?.stills ?? []);
  for (const name of names) {
    const image = await page.evaluate(([id, format]) => window.recorder?.still(id, format) ?? '', [
      name,
      webp(0.82),
    ] as const);
    save(`${publicDir}/gallery/${name}.webp`, image);
  }
}

/** Obraz podglądu linku: kadr startowy filmu przycięty do 1200×630. */
function createPreview() {
  // biome-ignore format: argumenty parami
  ffmpeg([
    '-i', `${publicDir}/video/poster.webp`, '-vf', 'crop=iw:iw*630/1200,scale=1200:630:flags=lanczos',
    '-map_metadata', '-1', '-q:v', '3', `${publicDir}/preview.jpg`,
  ]);
}

/** Kreator ma napisy, więc każdy język dostaje własny obraz. */
async function recordCreator(browser: Browser) {
  for (const locale of LOCALES) {
    const page = await browser.newPage({
      locale,
      viewport: { width: 1280, height: 720 },
      deviceScaleFactor: 1.25,
      reducedMotion: 'reduce',
    });
    // Płatki na ekranie kreatora losuje przeglądarka; ziarno daje zawsze ten sam układ.
    await page.addInitScript(() => {
      let state = 7;
      Math.random = () => {
        state = (Math.imul(state, 48271) >>> 0) % 2147483647;
        return state / 2147483647;
      };
    });
    await page.goto(`${origin}/dev/video?view=creator`);
    await page.addStyleTag({ content: 'nextjs-portal { display: none }' });
    await page.locator('canvas').waitFor({ timeout: 180_000 });
    // Scena jest gotowa, gdy kolejne zrzuty są takie same i coś już na nich widać.
    let last = '';
    for (let same = 0; same < 3; ) {
      await page.waitForTimeout(700);
      const next = (await page.screenshot()).toString('base64');
      same = next === last ? same + 1 : 0;
      last = next;
    }
    const source = `${workDir}/creator.${locale}.png`;
    save(source, last);
    // Konwersja w przeglądarce, żeby nie wymagać libwebp w ffmpeg.
    const image = await page.evaluate(async (png) => {
      const bytes = Uint8Array.from(atob(png), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
      const url = canvas.toDataURL('image/webp', 0.85);
      return url.slice(url.indexOf(',') + 1);
    }, last);
    save(`${publicDir}/gallery/creator.${locale}.webp`, image);
    await page.close();
  }
}

const encoder = chooseEncoder();
rmSync(workDir, { recursive: true, force: true });
for (const dir of [workDir, `${publicDir}/video`, `${publicDir}/gallery`]) {
  mkdirSync(dir, { recursive: true });
}
const server = await startServer();
let browser: Browser | undefined;
try {
  browser = await chromium.launch({
    args: process.env.SOFTWARE_GL
      ? []
      : ['--enable-gpu', '--use-angle=gl-egl', '--ignore-gpu-blocklist'],
  });
  const page = await openStage(browser);
  await recordStills(page);
  createPreview();
  const frames = `${workDir}/frames.mkv`;
  const seconds = await recordFrames(page, frames);
  await page.close();
  await recordCreator(browser);
  encodeVideo(frames, seconds, encoder);
} finally {
  await browser?.close();
  stopServer(server);
}
if (!process.env.KEEP_FRAMES) rmSync(workDir, { recursive: true, force: true });
