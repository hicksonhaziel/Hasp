import { readdir, readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
const { Pool } = pg;

export { seedDemoData, type SeedResult } from './seed-demo.js';

export type DbPool = pg.Pool;

export function createPool(connectionString?: string): pg.Pool {
  const url =
    connectionString ??
    process.env.DATABASE_URL ??
    'postgresql://hasp:hasp_dev@127.0.0.1:5433/hasp';
  const pool = new Pool({
    connectionString: url,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
    connectionTimeoutMillis: 10000,
  });
  // A dropped idle session is discarded by pg. Never log connection details.
  pool.on('error', () => console.warn('Idle database connection closed'));
  return pool;
}

/** Apply any unapplied SQL files in packages/db/migrations in sorted order. */
export async function runMigrations(pool: pg.Pool, migrationsDir?: string): Promise<string[]> {
  const dir =
    migrationsDir ?? resolve(dirname(fileURLToPath(import.meta.url)), '../migrations');
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();

  const applied: string[] = [];
  const client = await pool.connect();
  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version TEXT PRIMARY KEY,
        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    const existing = await client.query<{ version: string }>(
      'SELECT version FROM schema_migrations',
    );
    const seen = new Set(existing.rows.map((r) => r.version));

    for (const file of files) {
      if (seen.has(file)) continue;
      const sql = await readFile(resolve(dir, file), 'utf8');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (version) VALUES ($1)', [file]);
        await client.query('COMMIT');
        applied.push(file);
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }
    return applied;
  } finally {
    client.release();
  }
}
