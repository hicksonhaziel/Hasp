import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createPool } from '../src/index.js';

describe('@hasp/db schema and pool', () => {
  it('ships 001_init.sql with all required core tables', async () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const sql = await readFile(resolve(dir, '../migrations/001_init.sql'), 'utf8');
    const requiredTables = [
      'organisations',
      'users',
      'memberships',
      'events',
      'sessions',
      'registrations',
      'commitments',
      'invoices',
      'checkins',
      'payouts',
      'reliability',
      'notifications',
      'jobs',
      'audit_log',
      'nodes',
      'channels',
      'experiments',
    ];
    for (const table of requiredTables) {
      expect(sql).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
  });

  it('creates a pg Pool cleanly', async () => {
    const pool = createPool('postgresql://hasp:hasp_dev@127.0.0.1:5433/hasp');
    expect(pool).toBeDefined();
    await pool.end();
  });
});
