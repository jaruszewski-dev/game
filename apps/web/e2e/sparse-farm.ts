import { isAbsolute, join } from 'node:path';
import { createDb, user } from '@osada/db';
import { insertFarm, testDatabaseUrl } from '@osada/db/testing';
import { createFarmState, type FarmState } from '@osada/game-core';
import type { TilePosition } from '@osada/game-data';
import { expect, type Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import type {} from '../src/game/scene/test-hook';
import { registerPlayer } from './player';

/** Wysoka trawa, jak na mapie startowej. */
export const GRASS = { x: 9, y: 20 };
/** Puste pole, jak na mapie startowej. */
export const EMPTY = { x: 6, y: 20 };

/** Domek i pickup stoją na każdej farmie: tyle dokładają do liczby modeli w scenie. */
export const BUILDING_COUNTS = { playerCabin: 1, pickup: 1 };

// Programowy WebGL w CI rysuje wolno, więc limity są hojne, a czekanie zawsze na warunek.
export const SLOW = { timeout: 60_000 };

export const clockHeader = (offset: number) => ({ 'x-test-clock-offset-ms': String(offset) });

export async function openGame(page: Page, scene = 'Zimowa mapa osady') {
  await page.goto('/game');
  await expect(page.getByLabel(scene)).toBeVisible(SLOW);
}

/** Środek pola na ekranie, w px okna przeglądarki. */
export async function tileToScreen(
  page: Page,
  tile: TilePosition,
): Promise<{ x: number; y: number }> {
  const point = await page.evaluate((at) => window.__farmTest?.tileToScreen(at), tile);
  if (!point) throw new Error('Brak window.__farmTest');
  return point;
}

export const selectedTile = (page: Page) => page.evaluate(() => window.__farmTest?.selectedTile());
export const modelCounts = (page: Page) => page.evaluate(() => window.__farmTest?.modelCounts());
export const character = (page: Page) => page.evaluate(() => window.__farmTest?.character());

/** Kamera i scena mają dwie klatki, żeby zareagować na to, co zrobił gracz. */
export async function twoFrames(page: Page): Promise<void> {
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
}

/** Wywołania rysowania w ostatniej klatce, już po ostatniej zmianie widoku. */
export async function drawCalls(page: Page): Promise<number> {
  await twoFrames(page);
  const calls = await page.evaluate(() => window.__farmTest?.drawCalls());
  if (calls === undefined) throw new Error('Brak window.__farmTest');
  return calls;
}

/** Zrzut okna do `SAMPLES_DIR/<name>.png`, tylko do obejrzenia: testy z repo go nie robią. */
export async function saveShot(page: Page, name: string): Promise<void> {
  const directory = process.env.SAMPLES_DIR;
  if (!directory || !isAbsolute(directory)) {
    throw new Error('Ustaw SAMPLES_DIR na pełną ścieżkę folderu na próbki');
  }
  await twoFrames(page);
  await page.screenshot({ path: join(directory, `${name}.png`) });
}

export async function clickTile(page: Page, tile: TilePosition) {
  const point = await tileToScreen(page, tile);
  await page.mouse.click(point.x, point.y);
  return point;
}

/** Klika pole, a potem czynność w menu, które się przy nim otworzy. */
export async function choose(page: Page, tile: TilePosition, action: string) {
  await clickTile(page, tile);
  await page.getByRole('button', { name: action, exact: true }).click(SLOW);
}

export const bar = (page: Page, name: string) =>
  page.getByRole('progressbar', { name, exact: true });
export async function readFarm(page: Page, offset = 0) {
  const response = await page.request.get('/api/farm', { headers: clockHeader(offset) });
  expect(response.status()).toBe(200);
  return response.json();
}

/** Środek ramki podświetlonego pola na ekranie; `null`, gdy jej nie widać. */
export async function hoverFrame(page: Page): Promise<{ x: number; y: number } | null> {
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

/** Zapisuje farmę istniejącemu kontu, także dosłowny stan w starej wersji zapisu. */
export async function storeFarm(
  email: string,
  farm: Omit<Parameters<typeof insertFarm>[1], 'userId'>,
) {
  const db = createDb(testDatabaseUrl('e2e'));
  try {
    const [owner] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
    if (!owner) throw new Error(`Brak konta ${email}`);
    return await insertFarm(db, { ...farm, userId: owner.id });
  } finally {
    await db.$client.end();
  }
}

/** Gracz z prawie pustą mapą: bez setek drzew scena rysuje się znacznie szybciej. */
export async function registerWithFarm(
  page: Page,
  changes: Partial<FarmState> = {},
  locale: 'pl' | 'en' = 'pl',
) {
  const { email } = await registerPlayer(page.request, locale);
  const objects: FarmState['objects'] = [
    { id: 1, type: 'obstacle', ...GRASS, obstacleId: 'tallGrass' },
  ];
  await storeFarm(email, { state: { ...createFarmState(Date.now()), objects, ...changes } });
}
