import { createDb } from '@osada/db';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createAuth } from './auth';
import { parseRateLimit } from './rate-limit';

function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Brak ${name}: uzupełnij .env według .env.example`);
  return value;
}

function createServices() {
  const db = createDb(requiredEnv('DATABASE_URL'));
  const auth = createAuth({
    db,
    secret: requiredEnv('BETTER_AUTH_SECRET'),
    baseURL: requiredEnv('BETTER_AUTH_URL'),
    rateLimit: parseRateLimit(process.env),
  });
  return { db, auth };
}

let services: ReturnType<typeof createServices> | undefined;

/** Powstaje przy pierwszym użyciu, więc `next build` nie potrzebuje bazy ani sekretów. */
function getServices() {
  services ??= createServices();
  return services;
}

export const getDb = () => getServices().db;
export const getAuth = () => getServices().auth;

export type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

export async function getSession() {
  // Najpierw nagłówki: w czasie budowania przerywają renderowanie, zanim potrzebne jest .env.
  const requestHeaders = await headers();
  return getAuth().api.getSession({ headers: requestHeaders });
}

/** Dla stron gry. Wywołuj w `page.tsx`: layout nie renderuje się przy każdym przejściu. */
export async function requireSession(): Promise<Session> {
  return (await getSession()) ?? redirect('/login');
}
