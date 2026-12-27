import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { FARM_SCHEMA_VERSION } from '@osada/game-core';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { Client } from 'pg';
import { type Db, farm, user } from '../src/index';

const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));

export const migrationsFolder = fileURLToPath(new URL('../drizzle', import.meta.url));

/** Adres z konfiguracji. Zmienne ustawione w środowisku mają pierwszeństwo przed .env. */
export function baseDatabaseUrl(): string {
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Brak DATABASE_URL: utwórz .env z .env.example');
  return url;
}

/** Osobna baza dla każdego worktree i zestawu testów: ten sam serwer, nazwa z hasha ścieżki repo. */
export function testDatabaseUrl(kind: 'test' | 'web_test' | 'e2e' = 'test'): string {
  const url = new URL(baseDatabaseUrl());
  const hash = createHash('sha256').update(repoRoot).digest('hex').slice(0, 8);
  url.pathname = `/osada_${kind}_${hash}`;
  return url.href;
}

/** Tworzy bazę testową od zera i zakłada tabele tymi samymi migracjami co db:migrate. */
export async function recreateDatabase(url: string): Promise<void> {
  const name = new URL(url).pathname.slice(1);

  const admin = new Client({ connectionString: baseDatabaseUrl() });
  await admin.connect();
  try {
    await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    await admin.query(`CREATE DATABASE "${name}"`);
  } finally {
    await admin.end();
  }

  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}

export async function insertUser(db: Db, values: Partial<typeof user.$inferInsert> = {}) {
  const id = values.id ?? randomUUID();
  const [row] = await db
    .insert(user)
    .values({ name: '', email: `${id}@example.com`, ...values, id })
    .returning();
  if (!row) throw new Error('INSERT do user nie zwrócił wiersza');
  return row;
}

/**
 * Jedyne miejsce, w którym testy wstawiają farmę. Brakującego właściciela zakłada samo.
 * Wersja domyślna jest bieżąca, bo starszą farmę pierwsze żądanie zakłada od nowa.
 */
export async function insertFarm(db: Db, values: Partial<typeof farm.$inferInsert> = {}) {
  const userId = values.userId ?? randomUUID();
  await db
    .insert(user)
    .values({ id: userId, name: '', email: `${userId}@example.com` })
    .onConflictDoNothing();
  const [row] = await db
    .insert(farm)
    .values({ schemaVersion: FARM_SCHEMA_VERSION, state: {}, ...values, userId })
    .returning();
  if (!row) throw new Error('INSERT do farm nie zwrócił wiersza');
  return row;
}
