import { createDb } from '@osada/db';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { checkMarketSeed } from '../server/market';
import { createAuth } from './auth';
import { parseRateLimit } from './rate-limit';
import { ConfigError, withSafeErrors } from './safe-error';
import { checkSecret } from './secret';

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new ConfigError(`Brak ${name}: uzupełnij .env według .env.example`);
  return value;
}

function createServices() {
  const db = createDb(requiredEnv('DATABASE_URL'));
  const baseURL = requiredEnv('BETTER_AUTH_URL');
  const marketSeed = checkMarketSeed(requiredEnv('MARKET_SEED'), baseURL);
  const auth = createAuth({
    db,
    secret: checkSecret(requiredEnv('BETTER_AUTH_SECRET'), baseURL),
    baseURL,
    rateLimit: parseRateLimit(process.env),
  });
  return { db, auth, marketSeed };
}

let services: ReturnType<typeof createServices> | undefined;

/** Powstaje przy pierwszym użyciu, więc `next build` nie potrzebuje bazy ani sekretów. */
function getServices() {
  services ??= createServices();
  return services;
}

export const getDb = () => getServices().db;
export const getAuth = () => getServices().auth;
/** Tajne ziarno cen: nie może trafić do odpowiedzi, logów ani klienta. */
export const getMarketSeed = () => getServices().marketSeed;

export type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

export const findSession = (requestHeaders: Headers) =>
  withSafeErrors(async () => getAuth().api.getSession({ headers: requestHeaders }));

export async function getSession() {
  // Najpierw nagłówki: w czasie budowania przerywają renderowanie, zanim potrzebne jest .env.
  return findSession(await headers());
}

/** Strony gry wołają `requirePlayer`, które sprawdza też postać. Wywołuj w `page.tsx`: layout nie renderuje się przy każdym przejściu. */
export async function requireSession(): Promise<Session> {
  return (await getSession()) ?? redirect('/login');
}
