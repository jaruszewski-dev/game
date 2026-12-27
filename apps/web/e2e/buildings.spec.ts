import { createDb, user } from '@osada/db';
import { insertFarm, testDatabaseUrl } from '@osada/db/testing';
import type { FarmState } from '@osada/game-core';
import { START_MAP, type TilePosition } from '@osada/game-data';
import { expect, type Page, test } from '@playwright/test';
import { eq } from 'drizzle-orm';
import { registerPlayer } from './player';
import {
  BUILDING_COUNTS,
  bar,
  choose,
  clickTile,
  EMPTY,
  GRASS,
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
/** Wolne pola tuż przy ścianach, widoczne w widoku z początku gry. */
const NEIGHBOURS = [NEIGHBOUR, { x: 3, y: 17 }, { x: 0, y: 22 }, { x: 1, y: 22 }, { x: 2, y: 21 }];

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
const character = (page: Page) => page.evaluate(() => window.__farmTest?.character());

const isInside = ({ x, z }: { x: number; z: number }) =>
  START_MAP.buildings.some(
    (area) =>
      x > area.x - 0.5 &&
      x < area.x + area.width - 0.5 &&
      z > area.y - 0.5 &&
      z < area.y + area.height - 0.5,
  );

async function onScreen(page: Page, tile: TilePosition) {
  const point = await page.evaluate((at) => window.__farmTest?.tileToScreen(at), tile);
  if (!point) throw new Error('Brak window.__farmTest');
  return point;
}

async function hoverTile(page: Page, tile: TilePosition) {
  const point = await onScreen(page, tile);
  await page.mouse.move(point.x, point.y);
}

/** Część pikseli słupa dymu nad kominem, które zmieniły się między kolejnymi zrzutami. */
async function smokeChange(page: Page): Promise<number> {
  const cabin = await onScreen(page, ON_TILES['środek domku']);
  // Przesunięcie dla widoku z początku gry w oknie o wysokości 720 px.
  const clip = { x: cabin.x - 43, y: cabin.y - 212, width: 60, height: 90 };
  const images: string[] = [];
  for (let shot = 0; shot < 5; shot++) {
    if (shot > 0) await page.waitForTimeout(1000);
    images.push((await page.screenshot({ clip })).toString('base64'));
  }
  return page.evaluate(async (sources) => {
    const frames: Uint8ClampedArray[] = [];
    for (const source of sources) {
      const bytes = Uint8Array.from(atob(source), (char) => char.charCodeAt(0));
      const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
      const context = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d');
      if (!context) throw new Error('Brak kontekstu 2D');
      context.drawImage(bitmap, 0, 0);
      frames.push(context.getImageData(0, 0, bitmap.width, bitmap.height).data);
    }
    let changed = 0;
    let all = 0;
    for (const [index, frame] of frames.entries()) {
      const previous = frames[index - 1];
      if (!previous) continue;
      for (let i = 0; i < frame.length; i += 4) {
        all += 1;
        const difference = [0, 1, 2].reduce(
          (sum, part) => sum + Math.abs((frame[i + part] ?? 0) - (previous[i + part] ?? 0)),
          0,
        );
        if (difference > 36) changed += 1;
      }
    }
    return changed / all;
  }, images);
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

test('mapę da się chwycić za domek i pickup, a pole pod kursorem nie jest klikane', async ({
  page,
}) => {
  await registerWithFarm(page);
  await openGame(page);

  /** Przesuwa mapę o stałą odległość; chwycone pole musi pójść za kursorem. */
  const drag = async (from: TilePosition, by: { x: number; y: number }) => {
    const start = await onScreen(page, from);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + by.x, start.y + by.y, { steps: 4 });
    await page.mouse.up();
    const end = await onScreen(page, from);
    expect(Math.hypot(end.x - start.x - by.x, end.y - start.y - by.y)).toBeLessThan(3);
  };

  for (const [name, place] of Object.entries(ON_TILES)) {
    await test.step(name, async () => {
      await drag(place, { x: 120, y: 40 });
      expect(await selectedTile(page)).toBeNull();
      await drag(place, { x: -120, y: -40 });
      expect(await selectedTile(page)).toBeNull();
    });
  }

  // Po przeciąganiu zwykłe kliknięcie nadal działa.
  await clickTile(page, EMPTY);
  await expect.poll(() => selectedTile(page), SLOW).toEqual(EMPTY);
});

test('wolne pola przy samych ścianach dają się zaznaczyć', async ({ page }) => {
  await registerWithFarm(page);
  await openGame(page);

  for (const tile of NEIGHBOURS) {
    await test.step(`${tile.x}, ${tile.y}`, async () => {
      await clickTile(page, tile);
      await expect.poll(() => selectedTile(page), SLOW).toEqual(tile);
      // Otwarte menu mogłoby zasłonić następne pole.
      await page.keyboard.press('Escape');
      await expect.poll(() => selectedTile(page), SLOW).toBeNull();
    });
  }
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
  // Bez animacji postać od razu staje przy polu.
  const worker = await character(page);
  if (!worker) throw new Error('Brak postaci');
  expect(worker.animation).toBe('till');
  expect(isInside(worker)).toBe(false);
});

test('farma sprzed domku i pickupa traci tylko to, co stało na ich polach', async ({ page }) => {
  const { email } = await registerPlayer(page.request);
  const now = Date.now();
  const none = { units: 0, recoverFrom: now };
  const till = (id: number, tile: TilePosition) => ({
    id,
    energyCost: 1,
    durationMs: 300_000,
    command: { type: 'till', ...tile },
  });
  const db = createDb(testDatabaseUrl('e2e'));
  let farmId = '';
  try {
    const [owner] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
    if (!owner) throw new Error(`Brak konta ${email}`);
    const stored = await insertFarm(db, {
      userId: owner.id,
      schemaVersion: 3,
      revision: 7,
      // Dosłowny zapis sprzed domku i pickupa, a nie wynik dzisiejszego kodu.
      state: {
        schemaVersion: 3,
        coins: 137,
        xp: 12,
        queueLimit: 3,
        energy: { value: 19, regenFrom: now },
        unlockedAreas: [{ x: 0, y: 0, width: 24, height: 24 }],
        nextObjectId: 7,
        objects: [
          { id: 1, type: 'obstacle', x: 1, y: 16, obstacleId: 'bush' },
          { id: 2, type: 'bed', x: 0, y: 20, crop: { cropId: 'carrot', grownAt: now } },
          { id: 3, type: 'obstacle', x: 2, y: 15, obstacleId: 'tallGrass' },
          { id: 4, type: 'obstacle', ...GRASS, obstacleId: 'tallGrass' },
          { id: 5, type: 'bed', x: 7, y: 21, crop: null },
        ],
        inventory: {
          seeds: { grain: 2, potato: 0, carrot: 0, tomato: 0 },
          products: { grain: 0, potato: 3, carrot: 0, tomato: 0 },
        },
        saturation: { grain: none, potato: none, carrot: none, tomato: none },
        queue: {
          startedAt: now,
          nextActionId: 4,
          actions: [till(1, { x: 0, y: 15 }), till(2, NEIGHBOUR), till(3, { x: 1, y: 21 })],
        },
      },
    });
    farmId = stored.id;
  } finally {
    await db.$client.end();
  }

  const kept = {
    coins: 137,
    xp: 12,
    // 19 i zwrot 2 za anulowane czynności, ale nie więcej niż maksimum.
    energy: { value: 20 },
    objects: [
      { id: 4, type: 'obstacle', ...GRASS },
      { id: 5, type: 'bed', x: 7, y: 21 },
    ],
    inventory: { seeds: { grain: 2 }, products: { potato: 3 } },
  };
  await openGame(page);
  const counts = await page.evaluate(() => window.__farmTest?.modelCounts());
  expect(counts).toEqual({ ...BUILDING_COUNTS, tallGrass: 1, bed: 1 });
  await expect(bar(page, 'Przygotowanie grządki')).toHaveCount(1, SLOW);
  expect(await readFarm(page)).toMatchObject({
    farmId,
    revision: 7,
    state: { ...kept, queue: { actions: [{ id: 2, command: { type: 'till', ...NEIGHBOUR } }] } },
  });

  // Pierwsza komenda zapisuje farmę już bez tych rzeczy.
  const accepted = page.waitForResponse('**/api/commands', SLOW);
  await choose(page, EMPTY, 'Zrób grządkę Energia: 1 Czas: 5:00');
  expect((await accepted).status()).toBe(200);
  expect(await readFarm(page)).toMatchObject({
    farmId,
    revision: 8,
    state: {
      ...kept,
      energy: { value: 19 },
      queue: { actions: [{ command: NEIGHBOUR }, { command: EMPTY }] },
    },
  });
});

test.describe('dym z komina', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('przy ograniczonych animacjach stoi', async ({ page }) => {
    await registerWithFarm(page);
    await openGame(page);
    expect(await smokeChange(page)).toBe(0);
  });

  test.describe('z animacjami', () => {
    test.use({ contextOptions: { reducedMotion: 'no-preference' } });

    test('unosi się nad domkiem', async ({ page }) => {
      await registerWithFarm(page);
      await openGame(page);
      // Same płatki śniegu zmieniają tu około 1% pikseli.
      expect(await smokeChange(page)).toBeGreaterThan(0.04);
    });
  });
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
        const place = await character(page);
        return place?.animation === 'sow' && place.z > 21.5;
      }, SLOW)
      .toBe(true);

    const places = await path.jsonValue();
    expect(places.some(({ x, z }) => x < 1 && z < 14)).toBe(true);
    expect(places.filter(isInside)).toEqual([]);

    await openGame(page);
    const restored = await character(page);
    if (!restored) throw new Error('Brak postaci');
    expect(isInside(restored)).toBe(false);
  });

  test('odświeżenie w trakcie pracy za domkiem stawia postać przy polu, nie w ścianie', async ({
    page,
  }) => {
    const tile = { x: 0, y: 14 };
    const now = Date.now();
    await registerWithFarm(page, {
      queue: {
        startedAt: now,
        nextActionId: 2,
        actions: [
          { id: 1, energyCost: 1, durationMs: 300_000, command: { type: 'till', ...tile } },
        ],
      },
    });
    for (let visit = 0; visit < 2; visit++) {
      await openGame(page);
      const worker = await character(page);
      if (!worker) throw new Error('Brak postaci');
      expect(worker.animation).toBe('till');
      expect(Math.hypot(worker.x - tile.x, worker.z - tile.y)).toBeLessThan(1.5);
      expect(isInside(worker)).toBe(false);
    }
  });
});
