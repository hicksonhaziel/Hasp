import { createPool, runMigrations } from './index.js';

const pool = createPool();
try {
  const applied = await runMigrations(pool);
  console.log('Migrations applied:', applied.length === 0 ? 'up to date' : applied);
} finally {
  await pool.end();
}
