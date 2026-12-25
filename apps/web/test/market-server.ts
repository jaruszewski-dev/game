import type { Sale } from '@osada/db';
import {
  applyCommand,
  type Command,
  createFarmState,
  type FarmState,
  type MarketFactors,
  nextMarketChangeAt,
  saturationUnits,
  settleFarm,
  unitPrice,
} from '@osada/game-core';
import type { CropId } from '@osada/game-data';
import { vi } from 'vitest';
import {
  type CommandRejection,
  type CommandResponse,
  commandRequestSchema,
  type FarmResponse,
  type Market,
  type MarketResponse,
} from '../src/game/farm-api';

/** Czas serwera na początku testu: równa godzina, więc ceny zmieniają się dokładnie po `HOUR`. */
export const T0 = 1_800_000_000_000;
export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
/** Droga odpowiedzi z serwera; żądanie dociera od razu. */
export const LATENCY = 100;

export const FARM_A = '00000000-0000-4000-8000-00000000000a';
export const FARM_B = '00000000-0000-4000-8000-00000000000b';

type Counts = Record<CropId, number>;

const NONE: Counts = { grain: 0, potato: 0, carrot: 0, tomato: 0 };

/** Mnożnik 1 w skali game-core: ceny równe bazowym ze specki. */
const EVEN: MarketFactors = { grain: 20_000, potato: 20_000, carrot: 20_000, tomato: 20_000 };

/** Nowa farma z podanymi plonami; `saturated` to sztuki obniżające cenę od `T0`. */
export function farmWith(
  products: Partial<Counts>,
  { saturated = {}, ...changes }: Partial<FarmState> & { saturated?: Partial<Counts> } = {},
): FarmState {
  const units = { ...NONE, ...saturated };
  const saturation = (cropId: CropId) => ({ units: units[cropId], recoverFrom: T0 });
  return {
    ...createFarmState(T0),
    objects: [],
    inventory: { seeds: NONE, products: { ...NONE, ...products } },
    saturation: {
      grain: saturation('grain'),
      potato: saturation('potato'),
      carrot: saturation('carrot'),
      tomato: saturation('tomato'),
    },
    ...changes,
  };
}

/**
 * Los jednego żądania. `down`: nie dotarło; `lost`: wykonane, ale odpowiedź przepadła; `hang`:
 * odpowiedź nigdy nie przychodzi; `delay`: przychodzi po tylu ms, z treścią z chwili żądania.
 */
export type Fault = 'down' | 'lost' | 'hang' | { delay: number } | { status: number };

/** API gry z zasadami `runCommand` i `quoteMarket`, ale z cenami ustawianymi w teście. */
export function createMarketServer(initial: FarmState) {
  const done = new Map<string, Sale | undefined>();
  let pendingQuotes = 0;

  const server = {
    farmId: FARM_A,
    state: initial,
    revision: 7,
    /** O ile zegar gracza wyprzedza zegar serwera. */
    clockSkew: 0,
    factors: EVEN,
    trends: { grain: 0, potato: 0, carrot: 0, tomato: 0 } as Record<CropId, -1 | 0 | 1>,
    /** Losy kolejnych żądań; potem wszystko działa. */
    commandFaults: [] as Fault[],
    quoteFaults: [] as Fault[],
    /** Notowania, których ważność już minęła, jak przy spóźnionym zegarze serwera. */
    quotesExpired: false,
    posts: [] as { body: string; request: Record<string, unknown> }[],
    /** Chwile żądań `GET /api/market` według zegara gracza. */
    quotes: [] as number[],
    maxPendingQuotes: 0,

    now: () => Date.now() - server.clockSkew,
    snapshot: (): FarmResponse => ({
      farmId: server.farmId,
      state: settleFarm(server.state, server.now()),
      revision: server.revision,
      serverTime: server.now(),
    }),
    market(): Market {
      const now = server.now();
      const quote = (cropId: CropId) => ({
        price: unitPrice(
          cropId,
          server.factors[cropId],
          saturationUnits(server.state, cropId, now),
        ),
        trend: server.trends[cropId],
        factor: server.factors[cropId],
      });
      return {
        nextChangeAt: server.quotesExpired ? now : nextMarketChangeAt(now),
        crops: {
          grain: quote('grain'),
          potato: quote('potato'),
          carrot: quote('carrot'),
          tomato: quote('tomato'),
        },
      };
    },
    /** Komenda z innej karty przeglądarki. */
    runElsewhere(command: Command) {
      const result = applyCommand(server.state, command, server.now(), server.factors);
      if (!result.ok) throw new Error(result.error);
      server.state = result.state;
      server.revision += 1;
    },
    /** W innej karcie zalogowało się konto z inną farmą. */
    switchAccount(state: FarmState, revision = 0) {
      server.farmId = FARM_B;
      server.state = state;
      server.revision = revision;
      done.clear();
    },
    handle(body: string): Response {
      const parsed = commandRequestSchema.safeParse(JSON.parse(body));
      if (!parsed.success) return Response.json({ code: 'INVALID_REQUEST' }, { status: 400 });
      const { commandId, farmId, revision, command } = parsed.data;
      const reject = (code: CommandRejection['code'], status: number) =>
        Response.json({ code, ...server.snapshot() }, { status });
      if (farmId !== undefined && farmId !== server.farmId) return reject('FARM_CHANGED', 409);
      if (!done.has(commandId)) {
        if (revision !== server.revision) return reject('STALE_REVISION', 409);
        const before = settleFarm(server.state, server.now());
        const result = applyCommand(before, command, server.now(), server.factors);
        if (!result.ok) return reject(result.error, 422);
        server.state = result.state;
        server.revision += 1;
        const coins = result.state.coins - before.coins;
        done.set(
          commandId,
          command.type === 'sell' ? { amount: command.amount, coins } : undefined,
        );
      }
      const sale = done.get(commandId);
      const response: CommandResponse = {
        ...server.snapshot(),
        ...(sale && { sale }),
        ...(command.type === 'sell' && { market: server.market() }),
      };
      return Response.json(response);
    },
    fetch: (async (input, init) => {
      const path = String(input);
      const method = init?.method ?? 'GET';
      if (path === '/api/farm' && method === 'GET') return Response.json(server.snapshot());
      if (path === '/api/market' && method === 'GET') {
        server.quotes.push(Date.now());
        pendingQuotes += 1;
        server.maxPendingQuotes = Math.max(server.maxPendingQuotes, pendingQuotes);
        try {
          return await deliver(server.quoteFaults.shift(), init?.signal, () => {
            const body: MarketResponse = { ...server.snapshot(), market: server.market() };
            return Response.json(body);
          });
        } finally {
          pendingQuotes -= 1;
        }
      }
      if (path === '/api/commands' && method === 'POST') {
        const body = String(init?.body);
        server.posts.push({ body, request: JSON.parse(body) });
        return deliver(server.commandFaults.shift(), init?.signal, () => server.handle(body));
      }
      throw new Error(`Nieoczekiwane żądanie: ${method} ${path}`);
    }) as typeof fetch,
  };
  return server;
}

export type MarketServer = ReturnType<typeof createMarketServer>;

async function deliver(
  fault: Fault | undefined,
  signal: AbortSignal | null | undefined,
  answer: () => Response,
): Promise<Response> {
  if (fault === 'down') throw new TypeError('fetch failed');
  if (typeof fault === 'object' && 'status' in fault) {
    await travel(LATENCY, signal);
    return Response.json({ code: 'INTERNAL_ERROR' }, { status: fault.status });
  }
  const response = answer();
  await travel(
    fault === 'hang' ? Number.POSITIVE_INFINITY : typeof fault === 'object' ? fault.delay : LATENCY,
    signal,
  );
  if (fault === 'lost') throw new TypeError('fetch failed');
  return response;
}

const travel = (ms: number, signal: AbortSignal | null | undefined) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) reject(signal.reason);
    signal?.addEventListener('abort', () => reject(signal.reason));
    if (Number.isFinite(ms)) setTimeout(resolve, ms);
  });

/** Prawdziwy `AbortSignal.timeout` nie używa podstawionego zegara. */
export const mockAbortTimeout = () =>
  vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('Timeout', 'TimeoutError')), ms);
    return controller.signal;
  });
