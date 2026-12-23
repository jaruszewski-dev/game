import { createHash, randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Db, farm } from '../src/index';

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

/** Osobna baza dla każdego worktree: ten sam serwer, nazwa z hasha ścieżki repo. */
export function testDatabaseUrl(): string {
  const url = new URL(baseDatabaseUrl());
  const hash = createHash('sha256').update(repoRoot).digest('hex').slice(0, 8);
  url.pathname = `/osada_test_${hash}`;
  return url.href;
}

/** Jedyne miejsce, w którym testy wstawiają farmę. */
export async function insertFarm(db: Db, values: Partial<typeof farm.$inferInsert> = {}) {
  const [row] = await db
    .insert(farm)
    .values({ userId: randomUUID(), schemaVersion: 1, state: {}, ...values })
    .returning();
  if (!row) throw new Error('INSERT do farm nie zwrócił wiersza');
  return row;
}
