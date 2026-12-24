import { randomUUID } from 'node:crypto';
import { type APIRequestContext, type APIResponse, expect, test } from '@playwright/test';
import { registerPlayer } from './player';

// Koszty i czasy z docs/specs/01-rozgrywka.md, ceny i XP z 04-ekonomia.md.
const SECOND = 1000;
const MINUTE = 60 * SECOND;
/** Pole z wysoką trawą na mapie startowej. */
const TILE = { x: 12, y: 23 };

const clockHeaders = (offset: number) => ({ 'x-test-clock-offset-ms': String(offset) });

async function snapshotOf(response: APIResponse) {
  const body = await response.json();
  expect(response.status(), JSON.stringify(body.code)).toBe(200);
  expect(body).toEqual({
    farmId: expect.any(String),
    state: expect.any(Object),
    revision: expect.any(Number),
    serverTime: expect.any(Number),
  });
  return body;
}

const readFarm = async (request: APIRequestContext, offset = 0) =>
  snapshotOf(await request.get('/api/farm', { headers: clockHeaders(offset) }));

const envelope = (command: object, revision: number) => ({
  commandId: randomUUID(),
  revision,
  command,
});

const send = (request: APIRequestContext, baseURL: string | undefined, data: object, offset = 0) =>
  request.post('/api/commands', {
    headers: { origin: baseURL ?? '', ...clockHeaders(offset) },
    data,
  });

test('gracz odczytuje farmę startową', async ({ request }) => {
  await registerPlayer(request);
  const before = Date.now();
  const farm = await snapshotOf(await request.get('/api/farm'));

  expect(farm.revision).toBe(0);
  expect(farm.state).toMatchObject({ coins: 50, xp: 0, energy: { value: 20 } });
  expect(farm.serverTime).toBeGreaterThanOrEqual(before);
  expect(farm.serverTime).toBeLessThanOrEqual(Date.now());
});

test('bez sesji API odpowiada 401', async ({ request, baseURL }) => {
  const responses = [
    await request.get('/api/farm'),
    await send(request, baseURL, envelope({ type: 'buySeeds', cropId: 'grain' }, 0)),
  ];
  for (const response of responses) {
    expect(response.status()).toBe(401);
    expect(await response.json()).toEqual({ code: 'UNAUTHORIZED' });
  }
});

test('nagłówek zegara testowego przesuwa czas serwera', async ({ request }) => {
  await registerPlayer(request);
  const offset = 60 * MINUTE;
  const before = Date.now();
  const { serverTime } = await readFarm(request, offset);

  expect(serverTime).toBeGreaterThanOrEqual(before + offset);
  expect(serverTime).toBeLessThanOrEqual(Date.now() + offset);
});

test('gracz przechodzi od zarośniętego pola do zebranego zboża', async ({ request, baseURL }) => {
  await registerPlayer(request);
  let revision = 0;
  let offset = 0;
  const run = async (command: object) => {
    const farm = await snapshotOf(
      await send(request, baseURL, envelope(command, revision), offset),
    );
    revision += 1;
    expect(farm.revision).toBe(revision);
    return farm.state;
  };
  const wait = async (ms: number) => {
    offset += ms;
    const farm = await readFarm(request, offset);
    // Upływ czasu nie zmienia rewizji.
    expect(farm.revision).toBe(revision);
    return farm.state;
  };
  const tile = ({ objects }: { objects: { x: number; y: number }[] }) =>
    objects.find(({ x, y }) => x === TILE.x && y === TILE.y);

  const clearing = await run({ type: 'clear', ...TILE });
  expect(clearing).toMatchObject({ xp: 0, energy: { value: 19 } });
  expect(tile(clearing)).toMatchObject({ type: 'obstacle', obstacleId: 'tallGrass' });
  const cleared = await wait(2 * MINUTE);
  expect(cleared).toMatchObject({ coins: 50, xp: 1, queue: { actions: [] } });
  expect(tile(cleared)).toBeUndefined();

  await run({ type: 'till', ...TILE });
  const tilled = await wait(5 * MINUTE);
  expect(tilled).toMatchObject({ coins: 50, xp: 1, queue: { actions: [] } });
  expect(tile(tilled)).toMatchObject({ type: 'bed', crop: null });

  const bought = await run({ type: 'buySeeds', cropId: 'grain' });
  expect(bought).toMatchObject({ coins: 35, xp: 1, inventory: { seeds: { grain: 1 } } });

  const sowing = await run({ type: 'sow', ...TILE, cropId: 'grain' });
  expect(sowing.inventory.seeds.grain).toBe(0);
  const sown = await wait(30 * SECOND);
  expect(sown).toMatchObject({ coins: 35, xp: 1, queue: { actions: [] } });
  expect(tile(sown)).toMatchObject({ type: 'bed', crop: { cropId: 'grain' } });

  await wait(9 * MINUTE);
  const harvest = { type: 'harvest', ...TILE };
  const early = await send(request, baseURL, envelope(harvest, revision), offset);
  expect(early.status()).toBe(422);
  expect(await early.json()).toMatchObject({ code: 'notGrown', revision });

  await wait(MINUTE);
  const harvesting = await run(harvest);
  expect(harvesting).toMatchObject({ xp: 1, inventory: { products: { grain: 0 } } });
  const harvested = await wait(10 * SECOND);
  expect(harvested).toMatchObject({
    coins: 35,
    xp: 4,
    inventory: { seeds: { grain: 0 }, products: { grain: 1 } },
    queue: { actions: [] },
  });
  expect(tile(harvested)).toMatchObject({ type: 'bed', crop: null });
});

test('powtórzony commandId nie działa drugi raz', async ({ request, baseURL }) => {
  await registerPlayer(request);
  const purchase = envelope({ type: 'buySeeds', cropId: 'grain' }, 0);

  const first = await snapshotOf(await send(request, baseURL, purchase));
  const second = await snapshotOf(await send(request, baseURL, purchase));
  const stored = await readFarm(request);

  for (const farm of [first, second, stored]) {
    expect(farm.revision).toBe(1);
    expect(farm.state).toMatchObject({ coins: 35, inventory: { seeds: { grain: 1 } } });
  }
});
