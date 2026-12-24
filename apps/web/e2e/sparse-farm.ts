import { createDb, user } from '@osada/db';
import { insertFarm, testDatabaseUrl } from '@osada/db/testing';
import { createFarmState, type FarmState } from '@osada/game-core';
import type { TilePosition } from '@osada/game-data';
import { expect, type Page } from '@playwright/test';
import { eq } from 'drizzle-orm';
import type {} from '../src/game/scene/test-hook';
import { registerPlayer } from './player';

/** Wysoka trawa, jak na mapie startowej. */
export const GRASS = { x: 12, y: 23 };
/** Puste pole, jak na mapie startowej. */
export const EMPTY = { x: 9, y: 23 };

// Programowy WebGL w CI rysuje wolno, więc limity są hojne, a czekanie zawsze na warunek.
export const SLOW = { timeout: 60_000 };

export const clockHeader = (offset: number) => ({ 'x-test-clock-offset-ms': String(offset) });

export async function openGame(page: Page, scene = 'Zimowa mapa osady') {
  await page.goto('/game');
  await expect(page.getByLabel(scene)).toBeVisible(SLOW);
}

export async function clickTile(page: Page, tile: TilePosition) {
  const point = await page.evaluate((at) => window.__farmTest?.tileToScreen(at), tile);
  if (!point) throw new Error('Brak window.__farmTest');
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

/** Gracz z prawie pustą mapą: bez setek drzew scena rysuje się znacznie szybciej. */
export async function registerWithFarm(
  page: Page,
  changes: Partial<FarmState> = {},
  locale: 'pl' | 'en' = 'pl',
) {
  const { email } = await registerPlayer(page.request, locale);
  const db = createDb(testDatabaseUrl('e2e'));
  try {
    const [owner] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
    if (!owner) throw new Error(`Brak konta ${email}`);
    const objects: FarmState['objects'] = [
      { id: 1, type: 'obstacle', ...GRASS, obstacleId: 'tallGrass' },
    ];
    await insertFarm(db, {
      userId: owner.id,
      state: { ...createFarmState(Date.now()), objects, ...changes },
    });
  } finally {
    await db.$client.end();
  }
}
