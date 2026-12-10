import { runMigrations } from '../db/run-migrations';

export default async function globalSetup(): Promise<void> {
  const connectionString = process.env.TEST_DATABASE_URL;
  if (!connectionString) {
    return;
  }
  await runMigrations(connectionString);
}
