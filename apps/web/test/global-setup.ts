import { recreateDatabase, testDatabaseUrl } from '@osada/db/testing';

export default async function setup(): Promise<void> {
  await recreateDatabase(testDatabaseUrl('web_test'));
}
