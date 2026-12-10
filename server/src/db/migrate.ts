import { config } from '../config';
import { runMigrations } from './run-migrations';

if (require.main === module) {
  runMigrations(config.DATABASE_URL).catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}
