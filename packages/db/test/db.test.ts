import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createPool } from '../src/index.js';

describe('@hasp/db schema and pool', () => {
  it('ships 001_init.sql and 002_phase2.sql with all required tables', async () => {
    const dir = dirname(fileURLToPath(import.meta.url));
    const sql1 = await readFile(resolve(dir, '../migrations/001_init.sql'), 'utf8');
    const sql2 = await readFile(resolve(dir, '../migrations/002_phase2.sql'), 'utf8');
    const combined = `${sql1}\n${sql2}`;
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
      'auth_magic_links',
      'user_sessions',
      'staff_checkin_links',
      'reconciliation_runs',
      'ops_settings',
    ];
    for (const table of requiredTables) {
      expect(combined).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    }
  });

  it('creates a pg Pool cleanly', async () => {
    const pool = createPool('postgresql://hasp:hasp_dev@127.0.0.1:5433/hasp');
    expect(pool).toBeDefined();
    await pool.end();
  });
});
