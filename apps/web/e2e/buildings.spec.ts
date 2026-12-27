import type { FarmState } from '@osada/game-core';
import { START_MAP, type TilePosition } from '@osada/game-data';
import { expect, type Page, test } from '@playwright/test';
import {
  bar,
  choose,
  clickTile,
  EMPTY,
  hoverFrame,
  openGame,
  readFarm,
  registerWithFarm,
  SLOW,
} from './sparse-farm';

// „Domek gracza i pickup” z docs/specs/01-rozgrywka.md.

/** W widoku z początku gry te miejsca na ziemi zasłania model. */
const HIDDEN = {
  'pole za domkiem': { x: 2, y: 14 },
  'drugie pole za domkiem': { x: 3, y: 14 },
  'skraj pola za pickupem': { x: 1.6, y: 19 },
};
const ON_TILES = {
  'środek domku': { x: 1, y: 16 },
  'środek pickupa': { x: 0.5, y: 20 },
};
const NEIGHBOUR = { x: 2, y: 18 };

test.describe.configure({ timeout: 180_000 });
test.use({
  locale: 'pl-PL',
  contextOptions: { reducedMotion: 'reduce' },
  viewport: { width: 1280, height: 480 },
});

let errors: string[] = [];

test.beforeEach(({ page }) => {
  errors = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
});

test.afterEach(() => {
  expect(errors).toEqual([]);
});

const selectedTile = (page: Page) => page.evaluate(() => window.__farmTest?.selectedTile());

async function hoverTile(page: Page, tile: TilePosition) {
  const point = await page.evaluate((at) => window.__farmTest?.tileToScreen(at), tile);
  if (!point) throw new Error('Brak window.__farmTest');
  await page.mouse.move(point.x, point.y);
}

test('domek i pickup nie dają się podświetlić ani kliknąć, także na polu za nimi', async ({
  page,
}) => {
  await registerWithFarm(page);
  await openGame(page);

  for (const [name, place] of Object.entries({ ...ON_TILES, ...HIDDEN })) {
    await test.step(name, async () => {
      // Najpierw zwykłe pole: brak ramki nie znaczy wtedy, że scena jeszcze nie reaguje.
      await hoverTile(page, EMPTY);
      await expect.poll(() => hoverFrame(page), SLOW).not.toBeNull();
      await hoverTile(page, place);
      await expect.poll(() => hoverFrame(page), SLOW).toBeNull();
      await clickTile(page, place);
      expect(await selectedTile(page)).toBeNull();
    });
  }

  // Zaznaczone wcześniej pole zostaje zaznaczone.
  await clickTile(page, EMPTY);
  await expect.poll(() => selectedTile(page), SLOW).toEqual(EMPTY);
  await clickTile(page, ON_TILES['środek domku']);
  await clickTile(page, ON_TILES['środek pickupa']);
  expect(await selectedTile(page)).toEqual(EMPTY);
});

test('na polu między domkiem a pickupem robi się grządkę jak wszędzie', async ({ page }) => {
  await registerWithFarm(page);
  await openGame(page);

  const stored = page.waitForResponse('**/api/commands', SLOW);
  await choose(page, NEIGHBOUR, 'Zrób grządkę Energia: 1 Czas: 5:00');
  expect((await stored).status()).toBe(200);
  await expect(bar(page, 'Przygotowanie grządki')).toBeVisible(SLOW);
  expect((await readFarm(page)).state.queue.actions).toMatchObject([
    { durationMs: 300_000, command: { type: 'till', ...NEIGHBOUR } },
  ]);
});

test.describe('z animacjami', () => {
  test.use({ contextOptions: { reducedMotion: 'no-preference' } });

  test('postać obchodzi domek i pickup, a po odświeżeniu też w nich nie stoi', async ({ page }) => {
    const behindCabin = { x: 0, y: 13 };
    const belowPickup = { x: 0, y: 22 };
    const ripe = { cropId: 'grain', grownAt: 0 } as const;
    const objects: FarmState['objects'] = [
      { id: 1, type: 'bed', ...behindCabin, crop: ripe },
      { id: 2, type: 'bed', ...belowPickup, crop: ripe },
    ];
    await registerWithFarm(page, { objects });
    await openGame(page);

    /** Każda klatka od startu, żeby żadne wejście w ścianę nie umknęło. */
    const path = await page.evaluateHandle(() => {
      const places: { x: number; z: number }[] = [];
      const sample = () => {
        const place = window.__farmTest?.character();
        if (place) places.push({ x: place.x, z: place.z });
        requestAnimationFrame(sample);
      };
      sample();
      return places;
    });
    const isInside = ({ x, z }: { x: number; z: number }) =>
      START_MAP.buildings.some(
        (area) =>
          x > area.x - 0.5 &&
          x < area.x + area.width - 0.5 &&
          z > area.y - 0.5 &&
          z < area.y + area.height - 0.5,
      );
    const character = () => page.evaluate(() => window.__farmTest?.character());

    const harvest = 'Zbierz plon Energia: 0 Czas: 0:10';
    const accepted: number[] = [];
    page.on('response', (response) => {
      if (new URL(response.url()).pathname === '/api/commands') accepted.push(response.status());
    });
    await choose(page, behindCabin, harvest);
    await choose(page, belowPickup, harvest);
    await expect.poll(() => accepted, SLOW).toEqual([200, 200]);
    await expect
      .poll(async () => {
        const place = await character();
        return place?.animation === 'sow' && place.z > 21.5;
      }, SLOW)
      .toBe(true);

    const places = await path.jsonValue();
    expect(places.some(({ x, z }) => x < 1 && z < 14)).toBe(true);
    expect(places.filter(isInside)).toEqual([]);

    await openGame(page);
    const restored = await character();
    if (!restored) throw new Error('Brak postaci');
    expect(isInside(restored)).toBe(false);
  });
});
