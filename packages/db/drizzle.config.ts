import { existsSync } from 'node:fs';
import { defineConfig } from 'drizzle-kit';

// Ścieżki są względem packages/db, skąd pnpm uruchamia drizzle-kit.
const envFile = '../../.env';
if (existsSync(envFile)) process.loadEnvFile(envFile);

export default defineConfig({
  dialect: 'postgresql',
  schema: './src/schema.ts',
  out: './drizzle',
  // db:generate nie potrzebuje bazy, więc brak adresu nie jest tu błędem.
  dbCredentials: { url: process.env.DATABASE_URL ?? '' },
});
