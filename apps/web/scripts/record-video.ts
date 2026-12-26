/**
 * Nagrywa wideo i obrazy strony głównej z modeli gry do `apps/web/public`.
 *
 *   pnpm --filter web record:video
 *
 * Potrzebuje ffmpeg z libsvtav1, Dockera i przeglądarki Playwrighta (`playwright install chromium`).
 * H.264 koduje libx264 w kontenerze z `x264.Dockerfile`. Sam uruchamia i zatrzymuje serwer. Zmienne:
 *   PORT=3000            port serwera
 *   KEEP_FRAMES=1        zostawia bezstratny film w node_modules/.cache/record-video/frames.mkv
 *   FRAMES=plik.mkv      koduje wideo i plakaty z takiego filmu, bez nagrywania od nowa
 *   ONLY=h264            koduje tylko ten format, `av1` albo `h264`
 *   SOFTWARE_GL=1        rysowanie bez karty graficznej (wielokrotnie wolniejsze)
 */
import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type Browser, chromium, type Page } from '@playwright/test';

// Kod gry importuje pliki bez rozszerzeń, a Node ich wymaga.
registerHooks({
  resolve: (specifier, context, next) =>
    next(/^\..*\/[\w-]+$/.test(specifier) ? `${specifier}.ts` : specifier, context),
});
const { FRAMES, VIDEO } = await import('../src/game/trailer/timeline');

const app = fileURLToPath(new URL('..', import.meta.url));
const publicDir = `${app}public`;
const workDir = `${app}node_modules/.cache/record-video`;
const port = Number(process.env.PORT || 3000);
const origin = `http://localhost:${port}`;

/** Rozdzielczości i limity ze specki; `crf` to najlepsza jakość AV1, od której zaczynamy próby. */
const VERSIONS = [
  { height: 720, maxBytes: 8_000_000, crf: 36 },
  { height: 1080, maxBytes: 12_000_000, crf: 38 },
  { height: 1440, maxBytes: 18_000_000, crf: 39 },
] as const;
type Version = (typeof VERSIONS)[number];
const LOCALES = ['pl', 'en'];
const X264_IMAGE = 'osada-x264';

const ffmpeg = (args: readonly string[]) =>
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    cwd: workDir,
    // Tylko błędy: libsvtav1 nie słucha `-loglevel`.
    env: { ...process.env, SVT_LOG: '1' },
    stdio: ['ignore', 'inherit', 'inherit'],
  });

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

async function recordFrames(page: Page, target: string) {
  const encoder = spawn(
    'ffmpeg',
    // biome-ignore format: argumenty parami
    ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'image2pipe', '-c:v', 'png',
      '-framerate', String(VIDEO.fps), '-i', '-', '-c:v', 'ffv1', '-g', '1', target],
    { stdio: ['pipe', 'inherit', 'inherit'] },
  );
  const closed = once(encoder, 'close');
  for (let index = 0; index < FRAMES; index++) {
    const image = await page.evaluate(
      (at) => window.recorder?.frame(at, { type: 'image/png' }) ?? '',
      index,
    );
    if (!encoder.stdin.write(Buffer.from(image, 'base64'))) await once(encoder.stdin, 'drain');
    if (index % 60 === 0) console.log(`klatka ${index}/${FRAMES}`);
  }
  encoder.stdin.end();
  const [code] = await closed;
  if (code !== 0) throw new Error('ffmpeg nie zapisał klatek');
}

const scale = (height: number) => `scale=-2:${height}:flags=lanczos+accurate_rnd+full_chroma_int`;

const input = (source: string, height: number, pixels: string) => [
  ...['-i', source, '-an', '-sn', '-dn', '-vf'],
  `${scale(height)}:out_color_matrix=bt709:out_range=tv,format=${pixels},setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv`,
];
/** Bez metadanych w pojemniku; `faststart` pozwala grać przed pobraniem całości. */
// biome-ignore format: argumenty parami
const CLEAN_MP4 = [
  '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:v', '+bitexact',
  '-metadata:s:v', 'encoder=', '-movflags', '+faststart',
];

function fits(target: string, maxBytes: number, setting: string) {
  const { size } = statSync(target);
  console.log(`${basename(target)}, ${setting}: ${(size / 1e6).toFixed(2)} MB`);
  return size <= maxBytes;
}

/** Pogarsza jakość po jednym stopniu, aż plik zmieści się w limicie. */
function encodeAv1(source: string, { height, maxBytes, crf }: Version) {
  const target = `${publicDir}/video/game-${height}p.av1.mp4`;
  for (let quality = crf; quality <= 63; quality++) {
    // biome-ignore format: argumenty parami
    ffmpeg([
      // 10 bitów: gładkie przejścia barw na niebie i śniegu bez pasów.
      ...input(source, height, 'yuv420p10le'),
      '-c:v', 'libsvtav1', '-preset', '3', '-crf', String(quality), '-g', String(FRAMES),
      // `variance-boost` pilnuje gładkich miejsc, czyli śniegu i podmuchów.
      '-svtav1-params', 'tune=0:lp=4:enable-variance-boost=1:variance-boost-strength=2',
      ...CLEAN_MP4, target,
    ]);
    if (fits(target, maxBytes, `crf ${quality}`)) return;
  }
  throw new Error(`${target} nie mieści się w ${maxBytes} bajtach`);
}

/** Od razu, bo nagrywanie trwa, a bez Dockera nie byłoby czym zakodować H.264. */
function buildX264() {
  try {
    execFileSync('docker', ['info'], { stdio: 'ignore' });
  } catch {
    throw new Error(
      'Docker nie działa, a kodowanie H.264 go potrzebuje. Uruchom go i spróbuj znowu.',
    );
  }
  execFileSync('docker', ['build', '--quiet', '--tag', X264_IMAGE, '-'], {
    input: readFileSync(`${app}scripts/x264.Dockerfile`),
    stdio: ['pipe', 'ignore', 'inherit'],
  });
}

/** Dwa przebiegi trafiają w zadany rozmiar i wiedzą z góry, że podmuchy śniegu będą trudne. */
function encodeH264(source: string, { height, maxBytes }: Version) {
  const name = `game-${height}p.h264.mp4`;
  const target = `${publicDir}/video/${name}`;
  // biome-ignore format: argumenty parami
  const container = [
    'run', '--rm', '--init', '--network', 'none', '--cpus', '8',
    '--user', `${process.getuid?.()}:${process.getgid?.()}`,
    // SELinux nie wpuszcza kontenera do cudzych plików, a zmiana ich etykiet byłaby trwała.
    '--security-opt', 'label=disable',
    '-v', `${source}:/frames.mkv:ro`, '-v', `${workDir}:/work`, '-v', `${publicDir}/video:/video`,
    X264_IMAGE, '-hide_banner', '-loglevel', 'error', '-y',
  ];
  for (const share of [0.99, 0.98, 0.96]) {
    const bitrate = Math.round((share * maxBytes * 8 * VIDEO.fps) / FRAMES);
    // biome-ignore format: argumenty parami
    const encode = [
      ...container, ...input('/frames.mkv', height, 'yuv420p'),
      '-c:v', 'libx264', '-preset', 'veryslow', '-tune', 'animation', '-profile:v', 'high',
      // Więcej klatek odniesienia podnosi poziom H.264 ponad to, co grają starsze urządzenia.
      '-refs', '4',
      // Bez mocniejszego `aq` w białych podmuchach widać schodki.
      '-x264-params', 'aq-mode=1:aq-strength=1.2',
      '-b:v', String(bitrate), '-g', String(FRAMES), '-threads', '8', '-passlogfile', '/work/x264',
    ];
    const run = (args: readonly string[]) =>
      execFileSync('docker', [...encode, ...args], { stdio: ['ignore', 'inherit', 'inherit'] });
    run(['-pass', '1', '-f', 'null', '-']);
    run(['-pass', '2', ...CLEAN_MP4, `/video/${name}`]);
    if (fits(target, maxBytes, `${Math.round(bitrate / 1000)} kb/s`)) return;
  }
  throw new Error(`${target} nie mieści się w ${maxBytes} bajtach`);
}

async function openStage(browser: Browser): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: VIDEO.width, height: VIDEO.height } });
  page.on('pageerror', (error) => console.error(error.message));
  await page.goto(`${origin}/dev/video`);
  await page.waitForFunction(() => window.recorder, null, { timeout: 180_000 });
  return page;
}

async function recordStills(page: Page) {
  const names = await page.evaluate(() => window.recorder?.stills ?? []);
  for (const name of names) {
    const image = await page.evaluate(([id, format]) => window.recorder?.still(id, format) ?? '', [
      name,
      { type: 'image/webp', quality: 0.82 },
    ] as const);
    save(`${publicDir}/gallery/${name}.webp`, image);
  }
}

/** Konwersja w przeglądarce, żeby nie wymagać libwebp w ffmpeg. */
async function saveWebp(page: Page, png: string, quality: number, target: string) {
  const image = await page.evaluate(
    async ([source, webpQuality]) => {
      const bytes = Uint8Array.from(atob(source), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
      const url = canvas.toDataURL('image/webp', webpQuality);
      return url.slice(url.indexOf(',') + 1);
    },
    [png, quality] as const,
  );
  save(target, image);
}

/** Pierwsza klatka filmu w każdej rozdzielczości, zmniejszona tak samo jak film. */
async function createPosters(browser: Browser, source: string) {
  const page = await browser.newPage();
  for (const { height } of VERSIONS) {
    const png = `${workDir}/poster-${height}.png`;
    ffmpeg(['-i', source, '-frames:v', '1', '-vf', scale(height), png]);
    const target = `${publicDir}/video/poster-${height}p.webp`;
    await saveWebp(page, readFileSync(png, 'base64'), 0.8, target);
  }
  await page.close();
}

/** Obraz podglądu linku: kadr startowy filmu przycięty do 1200×630. */
function createPreview(source: string) {
  // biome-ignore format: argumenty parami
  ffmpeg([
    '-i', source, '-frames:v', '1',
    '-vf', 'crop=iw:iw*630/1200,scale=1200:630:flags=lanczos:out_range=pc,format=yuvj420p',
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
    await saveWebp(page, last, 0.85, `${publicDir}/gallery/creator.${locale}.webp`);
    await page.close();
  }
}

/** Nagrywa bezstratny film i obrazy strony. */
async function record(browser: Browser, target: string) {
  const server = await startServer();
  try {
    const page = await openStage(browser);
    await recordStills(page);
    await recordFrames(page, target);
    await page.close();
    createPreview(target);
    await recordCreator(browser);
  } finally {
    stopServer(server);
  }
}

const only = process.env.ONLY;
if (only !== 'av1') buildX264();
const recorded = process.env.FRAMES && resolve(process.env.FRAMES);
const source = recorded || `${workDir}/frames.mkv`;
if (!recorded) rmSync(workDir, { recursive: true, force: true });
for (const dir of [workDir, `${publicDir}/video`, `${publicDir}/gallery`]) {
  mkdirSync(dir, { recursive: true });
}
const browser = await chromium.launch({
  args: process.env.SOFTWARE_GL
    ? []
    : ['--enable-gpu', '--use-angle=gl-egl', '--ignore-gpu-blocklist'],
});
try {
  if (!recorded) await record(browser, source);
  await createPosters(browser, source);
} finally {
  await browser.close();
}
for (const version of VERSIONS) {
  if (only !== 'h264') encodeAv1(source, version);
  if (only !== 'av1') encodeH264(source, version);
}
if (!process.env.KEEP_FRAMES && !recorded) rmSync(workDir, { recursive: true, force: true });
