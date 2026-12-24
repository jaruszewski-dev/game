import { and, eq, isNull } from 'drizzle-orm';
import type { Db } from './client';
import { user } from './schema';

export async function setUserLocale(
  db: Db,
  userId: string,
  locale: (typeof user.$inferSelect)['locale'],
): Promise<void> {
  await db.update(user).set({ locale, updatedAt: new Date() }).where(eq(user.id, userId));
}

/** Zapisany wygląd postaci bez sprawdzania albo `null`, gdy gracz jeszcze jej nie stworzył. */
export async function readUserAppearance(db: Db, userId: string): Promise<unknown> {
  const [row] = await db
    .select({ appearance: user.appearance })
    .from(user)
    .where(eq(user.id, userId));
  return row?.appearance ?? null;
}

/** Zapisuje wygląd tylko raz. `false`: postać już istnieje i nic się nie zmieniło. */
export async function createUserAppearance(
  db: Db,
  userId: string,
  appearance: object,
): Promise<boolean> {
  // Warunek w samym UPDATE: z równoczesnych zapisów wygrywa dokładnie jeden.
  const created = await db
    .update(user)
    .set({ appearance, updatedAt: new Date() })
    .where(and(eq(user.id, userId), isNull(user.appearance)))
    .returning({ id: user.id });
  return created.length > 0;
}
