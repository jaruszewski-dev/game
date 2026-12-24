import { readUserAppearance } from '@osada/db';
import { redirect } from 'next/navigation';
import { withSafeErrors } from '../../auth/safe-error';
import { getDb, requireSession, type Session } from '../../auth/server';
import { type Appearance, parseAppearance } from './appearance';

/**
 * Wygląd postaci gracza albo `null`, gdy jeszcze jej nie stworzył. Uszkodzony zapis zgłasza błąd:
 * z `null` gracz utknąłby w kreatorze, który nie nadpisuje istniejącej postaci.
 */
export async function findAppearance(userId: string): Promise<Appearance | null> {
  const stored = await withSafeErrors(() => readUserAppearance(getDb(), userId));
  if (stored === null) return null;
  const appearance = parseAppearance(stored);
  if (!appearance) throw new Error('Zapisany wygląd postaci jest uszkodzony');
  return appearance;
}

/** Dla stron gry, zamiast `requireSession`: bez sesji do logowania, bez postaci do kreatora. */
export async function requirePlayer(): Promise<{ session: Session; appearance: Appearance }> {
  const session = await requireSession();
  const appearance = (await findAppearance(session.user.id)) ?? redirect('/character');
  return { session, appearance };
}
