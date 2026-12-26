import { START_MAP, START_MAP_SIZE, type TilePosition } from '@osada/game-data';
import { expect, type Page, test } from '@playwright/test';
import {
  bar,
  choose,
  clickTile,
  EMPTY,
  GRASS,
  openGame,
  registerWithFarm,
  SLOW,
} from './sparse-farm';

// Kamera w grze według „Sceny 3D” z docs/specs/03-technologia.md. Pola i granice liczymy z danych
// mapy, bo jej rozmiar może się zmienić.
type Point = { x: number; y: number };

const VIEW = { width: 1280, height: 480 };
const CENTER = { x: VIEW.width / 2, y: VIEW.height / 2 };
/** Zewnętrzne krawędzie mapy: pole ma bok 1, a środek w liczbach całkowitych. */
const MIN = -0.5;
const MAX = START_MAP_SIZE - 0.5;
/** Jedno zdarzenie kółka z zapasem ponad wszystko, co gra przyjmuje naraz. */
const BIG_WHEEL = 1000;

test.describe.configure({ timeout: 240_000 });
test.use({ contextOptions: { reducedMotion: 'reduce' }, locale: 'pl-PL', viewport: VIEW });

let errors: string[] = [];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await registerWithFarm(page);
  await openGame(page);
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

async function view(page: Page) {
  const current = await page.evaluate(() => window.__farmTest?.view());
  if (!current) throw new Error('Brak window.__farmTest');
  return current;
}

async function onScreen(page: Page, tile: TilePosition): Promise<Point> {
  const point = await page.evaluate((at) => window.__farmTest?.tileToScreen(at), tile);
  if (!point) throw new Error('Brak window.__farmTest');
  return point;
}

const selectedTile = (page: Page) => page.evaluate(() => window.__farmTest?.selectedTile());

/** Kamera miałaby dwie klatki, żeby się ruszyć. */
const twoFrames = (page: Page) =>
  page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );

type Button = 'left' | 'middle' | 'right';

async function drag(page: Page, from: Point, to: Point, button: Button = 'left') {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down({ button });
  await page.mouse.move(to.x, to.y, { steps: 2 });
  await page.mouse.up({ button });
}

function expectClose(actual: Point, expected: Point, tolerance: number) {
  expect(Math.abs(actual.x - expected.x)).toBeLessThanOrEqual(tolerance);
  expect(Math.abs(actual.y - expected.y)).toBeLessThanOrEqual(tolerance);
}

type View = Awaited<ReturnType<typeof view>>;

function expectSameAngles(actual: View, expected: View) {
  expect(actual.polarAngle).toBeCloseTo(expected.polarAngle, 5);
  expect(actual.azimuth).toBeCloseTo(expected.azimuth, 5);
}

/** Kręci kółkiem w jedną stronę, aż zoom przestanie się zmieniać. */
async function wheelToLimit(page: Page, deltaY: number) {
  let { distance } = await view(page);
  for (let turn = 0; turn < 20; turn++) {
    await page.mouse.wheel(0, deltaY);
    await twoFrames(page);
    const next = (await view(page)).distance;
    if (next === distance) return distance;
    distance = next;
  }
  throw new Error('Zoom nie ma granicy');
}

/** Środek ramki podświetlonego pola na ekranie; `null`, gdy jej nie widać. */
async function hoverFrame(page: Page): Promise<Point | null> {
  const image = (await page.screenshot()).toString('base64');
  return page.evaluate(async (source) => {
    const bytes = Uint8Array.from(atob(source), (char) => char.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
    if (!context) throw new Error('Brak kontekstu 2D');
    context.drawImage(bitmap, 0, 0);
    const { data } = context.getImageData(0, 0, bitmap.width, bitmap.height);
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < data.length; i += 4) {
      // PALETTE.tileHover: ramka nie ma cieni ani mgły, więc kolor jest dokładny.
      const [r = 0, g = 0, b = 0] = [data[i], data[i + 1], data[i + 2]];
      if (Math.abs(r - 0x4f) + Math.abs(g - 0x8f) + Math.abs(b - 0xd0) > 6) continue;
      const pixel = i / 4;
      const x = pixel % bitmap.width;
      const y = Math.floor(pixel / bitmap.width);
      [left, right] = [Math.min(left, x), Math.max(right, x)];
      [top, bottom] = [Math.min(top, y), Math.max(bottom, y)];
    }
    return left > right ? null : { x: (left + right) / 2, y: (top + bottom) / 2 };
  }, image);
}

test('widok zaczyna na postaci, a przeciągnięte pole zostaje pod kursorem i nie jest klikane', async ({
  page,
}) => {
  const start = await view(page);
  expect(start.target.x).toBeCloseTo(START_MAP.start.x);
  expect(start.target.z).toBeCloseTo(START_MAP.start.y);
  expect(await page.evaluate(() => window.__farmTest?.character())).toMatchObject({
    x: START_MAP.start.x,
    z: START_MAP.start.y,
  });

  for (const [dx, dy] of [
    [110, 0],
    [-110, 0],
    [0, 70],
    [0, -70],
  ] as const) {
    const grabbed = await onScreen(page, EMPTY);
    await page.mouse.move(grabbed.x, grabbed.y);
    await page.mouse.down();
    // Bez wygładzania pole jest pod kursorem od razu, także w połowie drogi.
    for (const part of [0.5, 1]) {
      const cursor = { x: grabbed.x + dx * part, y: grabbed.y + dy * part };
      await page.mouse.move(cursor.x, cursor.y);
      expectClose(await onScreen(page, EMPTY), cursor, 2);
    }
    await page.mouse.up();
    const end = await view(page);
    expect(end.distance).toBeCloseTo(start.distance, 5);
    expectSameAngles(end, start);
    expect(await selectedTile(page)).toBeNull();
  }
});

test('kierunek i nachylenie są stałe: przyciski, klawisze i krawędzie mapy', async ({ page }) => {
  const start = await view(page);
  // Z południowego zachodu na północny wschód, ok. 42 stopnie w dół.
  expect((start.azimuth * 180) / Math.PI).toBeCloseTo(-45, 3);
  expect(Math.abs(90 - (start.polarAngle * 180) / Math.PI - 42)).toBeLessThan(2);

  const aside = { x: CENTER.x + 120, y: CENTER.y - 60 };
  await drag(page, CENTER, aside, 'middle');
  await twoFrames(page);
  expect(await view(page)).toEqual(start);

  for (const [modifier, button] of [
    ['Control', 'left'],
    ['Shift', 'left'],
    ['Alt', 'left'],
    ['Control', 'right'],
    ['Shift', 'right'],
  ] as const) {
    await page.keyboard.down(modifier);
    await drag(page, CENTER, aside, button);
    await page.keyboard.up(modifier);
    await twoFrames(page);
    const now = await view(page);
    expectSameAngles(now, start);
    expect(now.distance).toBeCloseTo(start.distance, 5);
  }

  await page.locator('canvas').click({ position: CENTER });
  await page.keyboard.press('Escape');
  for (const modifier of ['', 'Control+', 'Shift+']) {
    for (const key of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) {
      await page.keyboard.press(modifier + key);
    }
  }
  await twoFrames(page);
  expectSameAngles(await view(page), start);

  // Z trochę większej odległości do krawędzi wystarcza jedno albo dwa przeciągnięcia.
  await page.mouse.move(CENTER.x, CENTER.y);
  for (let turn = 0; turn < 2; turn++) {
    await page.mouse.wheel(0, BIG_WHEEL);
    await twoFrames(page);
  }
  const { distance } = await view(page);
  expect(distance).toBeGreaterThan(start.distance);

  // Każdy kierunek ekranu kończy się w innym rogu mapy.
  for (const { dx, dy, corner } of [
    { dx: -600, dy: 0, corner: { x: MAX, z: MAX } },
    { dx: 600, dy: 0, corner: { x: MIN, z: MIN } },
    { dx: 0, dy: 230, corner: { x: MAX, z: MIN } },
    { dx: 0, dy: -230, corner: { x: MIN, z: MAX } },
  ]) {
    await expect(async () => {
      await drag(page, CENTER, { x: CENTER.x + dx, y: CENTER.y + dy });
      const now = await view(page);
      expectSameAngles(now, start);
      expect(now.distance).toBeCloseTo(distance, 5);
      for (const value of [now.target.x, now.target.z]) {
        expect(value).toBeGreaterThanOrEqual(MIN);
        expect(value).toBeLessThanOrEqual(MAX);
      }
      expect(now.target).toEqual(corner);
    }).toPass(SLOW);
  }
});

test('kółko zatrzymuje się z bliska i tam, gdzie widać całą mapę', async ({ page }) => {
  const start = await view(page);
  await page.mouse.move(CENTER.x, CENTER.y);

  const near = await wheelToLimit(page, -BIG_WHEEL);
  expect(near).toBeLessThan(start.distance);
  expectSameAngles(await view(page), start);
  expect((await view(page)).target).toEqual(start.target);

  const far = await wheelToLimit(page, BIG_WHEEL);
  expect(far).toBeGreaterThan(start.distance);
  expectSameAngles(await view(page), start);
  expect((await view(page)).target).toEqual(start.target);

  const middle = { x: (MIN + MAX) / 2, y: (MIN + MAX) / 2 };
  await drag(page, await onScreen(page, middle), CENTER);
  expectClose(await onScreen(page, middle), CENTER, 2);
  for (const x of [MIN, MAX]) {
    for (const y of [MIN, MAX]) {
      const corner = await onScreen(page, { x, y });
      expect(corner.x).toBeGreaterThanOrEqual(0);
      expect(corner.x).toBeLessThanOrEqual(VIEW.width);
      expect(corner.y).toBeGreaterThanOrEqual(0);
      expect(corner.y).toBeLessThanOrEqual(VIEW.height);
    }
  }
});

test('po przesunięciu i zoomie podświetlenie, klik, menu i pasek pasują do pola', async ({
  page,
}) => {
  /** Menu stoi obok pola, na jego wysokości. */
  const expectMenuAt = async (tile: TilePosition) => {
    const menu = page.locator('.fixed').filter({ has: button });
    await expect(async () => {
      const at = await onScreen(page, tile);
      const box = await menu.boundingBox();
      if (!box) throw new Error('Brak menu');
      expect(box.x).toBeGreaterThan(at.x);
      expect(box.x - at.x).toBeLessThan(120);
      expect(box.y).toBeLessThan(at.y);
      expect(box.y + box.height).toBeGreaterThan(at.y);
    }).toPass(SLOW);
  };
  /** Pasek stoi nad polem, na jego środku. */
  const expectBarAt = async (tile: TilePosition) => {
    await expect(async () => {
      const at = await onScreen(page, tile);
      const box = await bar(page, 'Przygotowanie grządki').boundingBox();
      if (!box) throw new Error('Brak paska');
      expect(Math.abs(box.x + box.width / 2 - at.x)).toBeLessThan(4);
      expect(box.y + box.height).toBeLessThan(at.y);
      expect(at.y - box.y).toBeLessThan(200);
    }).toPass(SLOW);
  };
  const button = page.getByRole('button', { name: 'Zamknij menu' });
  const start = await view(page);

  await drag(page, CENTER, { x: CENTER.x + 60, y: CENTER.y + 40 });
  await page.mouse.wheel(0, -200);
  await expect.poll(async () => (await view(page)).distance, SLOW).toBeLessThan(start.distance);

  const at = await onScreen(page, EMPTY);
  await page.mouse.move(at.x, at.y);
  await expect(async () => {
    expectClose((await hoverFrame(page)) ?? { x: 0, y: 0 }, at, 5);
  }).toPass(SLOW);

  await clickTile(page, EMPTY);
  await expect.poll(() => selectedTile(page), SLOW).toEqual(EMPTY);
  await expectMenuAt(EMPTY);
  // Otwarte menu idzie za polem.
  await drag(page, at, { x: at.x - 90, y: at.y + 30 });
  expect(await selectedTile(page)).toEqual(EMPTY);
  await expectMenuAt(EMPTY);
  await page.keyboard.press('Escape');

  await choose(page, EMPTY, 'Zrób grządkę Energia: 1 Czas: 5:00');
  await expect(bar(page, 'Przygotowanie grządki')).toBeVisible(SLOW);
  await expectBarAt(EMPTY);

  // Kółko nad nieruchomym kursorem wsuwa pod niego inne pole i to ono jest podświetlone.
  const cursor = { x: CENTER.x + 200, y: CENTER.y + 100 };
  await page.mouse.move(cursor.x, cursor.y);
  const { distance } = await view(page);
  await page.mouse.wheel(0, 300);
  await expect.poll(async () => (await view(page)).distance, SLOW).toBeGreaterThan(distance);
  await expectBarAt(EMPTY);
  await expect(async () => {
    const frame = await hoverFrame(page);
    const left = await onScreen(page, EMPTY);
    const right = await onScreen(page, { x: EMPTY.x + 1, y: EMPTY.y + 1 });
    // Pole ma na ekranie kształt rombu o tej szerokości.
    expectClose(frame ?? { x: 0, y: 0 }, cursor, (right.x - left.x) / 2 + 2);
  }).toPass(SLOW);

  await clickTile(page, GRASS);
  await expect.poll(() => selectedTile(page), SLOW).toEqual(GRASS);
  await expectMenuAt(GRASS);
});

test.describe('z wygładzaniem', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('widok dogania kursor i staje z chwyconym polem dokładnie pod nim', async ({ page }) => {
    const from = await onScreen(page, EMPTY);
    const to = { x: from.x + 90, y: from.y + 60 };
    await drag(page, from, to);
    await expect(async () => expectClose(await onScreen(page, EMPTY), to, 2)).toPass(SLOW);
    expect(await selectedTile(page)).toBeNull();
  });
});
