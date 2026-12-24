import { recreateDatabase, testDatabaseUrl } from './database';

export default async function setup(): Promise<void> {
  await recreateDatabase(testDatabaseUrl());
}
