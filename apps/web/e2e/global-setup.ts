import { recreateDatabase, testDatabaseUrl } from '@osada/db/testing';
import { acquireE2eLock } from './lock';

/** Zwrócona funkcja zwalnia blokadę: Playwright woła ją po testach i zatrzymaniu serwera. */
export default async function setup(): Promise<() => Promise<void>> {
  const release = await acquireE2eLock();
  try {
    await recreateDatabase(testDatabaseUrl('e2e'));
  } catch (error) {
    await release();
    throw error;
  }
  return release;
}
