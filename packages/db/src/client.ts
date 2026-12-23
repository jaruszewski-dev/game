import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

/** Tworzy pulę połączeń. Zamknięcie: `await db.$client.end()`. */
export function createDb(url: string) {
  const db = drizzle(new Pool({ connectionString: url }), { schema });
  // Bez obsługi zerwanie bezczynnego połączenia kończy proces; pula sama otworzy nowe.
  db.$client.on('error', (error) => console.error('Zerwane połączenie z bazą:', error.message));
  return db;
}

export type Db = ReturnType<typeof createDb>;
