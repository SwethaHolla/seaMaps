import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Client } from 'pg';
import { sslForConnection } from './connection';

const migrationsDir = resolve(__dirname, '../../migrations');

async function ensureMigrationsTable(client: Client): Promise<void> {
  await client.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       filename TEXT PRIMARY KEY,
       applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
     )`,
  );
}

async function getAppliedMigrations(client: Client): Promise<Set<string>> {
  const result = await client.query<{ filename: string }>('SELECT filename FROM schema_migrations');
  return new Set(result.rows.map((row) => row.filename));
}

async function getPendingMigrations(client: Client): Promise<string[]> {
  const files = (await readdir(migrationsDir)).filter((file) => file.endsWith('.sql')).sort();
  const applied = await getAppliedMigrations(client);
  return files.filter((file) => !applied.has(file));
}

async function applyMigration(client: Client, file: string): Promise<void> {
  const sql = await readFile(resolve(migrationsDir, file), 'utf8');

  await client.query('BEGIN');
  try {
    await client.query(sql);
    await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  }
}

// Fixed key so concurrent deploys serialise instead of racing on schema_migrations.
const MIGRATION_LOCK_KEY = 748_213;

export async function runMigrations(connectionString: string): Promise<void> {
  const client = new Client({ connectionString, ssl: sslForConnection(connectionString) });
  await client.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [MIGRATION_LOCK_KEY]);
    try {
      await ensureMigrationsTable(client);
      const pending = await getPendingMigrations(client);

      if (pending.length === 0) {
        console.log('No pending migrations.');
        return;
      }

      for (const file of pending) {
        await applyMigration(client, file);
        console.log(`Applied ${file}`);
      }
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [MIGRATION_LOCK_KEY]);
    }
  } finally {
    await client.end();
  }
}
