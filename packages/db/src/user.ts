import { eq } from 'drizzle-orm';
import type { Db } from './client';
import { user } from './schema';

export async function setUserLocale(
  db: Db,
  userId: string,
  locale: (typeof user.$inferSelect)['locale'],
): Promise<void> {
  await db.update(user).set({ locale, updatedAt: new Date() }).where(eq(user.id, userId));
}
