import { randomBytes, randomUUID } from 'node:crypto';
import { createPool, runMigrations } from './index.js';

/**
 * Idempotent seed script (`P1-01`) creating a sample organisation and upcoming sandbox event.
 */
async function seed() {
  const pool = createPool();
  try {
    await runMigrations(pool);

    const orgSlug = 'hasp-demo-org';
    const existingOrg = await pool.query<{ id: string }>(
      'SELECT id FROM organisations WHERE slug = $1',
      [orgSlug],
    );
    const orgId = existingOrg.rows[0]?.id ?? randomUUID();
    if (!existingOrg.rows[0]) {
      await pool.query(
        'INSERT INTO organisations (id, slug, name, accent_color) VALUES ($1, $2, $3, $4)',
        [orgId, orgSlug, 'Hasp Demo Collective', '#D97706'],
      );
    }

    const eventSlug = 'fiber-demo-meetup';
    const existingEv = await pool.query<{ id: string }>(
      'SELECT id FROM events WHERE slug = $1',
      [eventSlug],
    );
    if (!existingEv.rows[0]) {
      const now = Date.now();
      const startsAt = new Date(now + 4 * 3600_000);
      const endsAt = new Date(now + 6 * 3600_000);
      await pool.query(
        `INSERT INTO events
         (id, organisation_id, slug, title, description, event_type, location_or_url, starts_at, ends_at, capacity, mode, deposit_amount_shannons, asset, lock_window_hours, grace_minutes, cancel_cutoff_hours)
         VALUES ($1, $2, $3, $4, $5, 'in_person', $6, $7, $8, 50, 'confirm_to_lock', $9, 'CKB', 36, 30, 1)`,
        [
          randomUUID(),
          orgId,
          eventSlug,
          'Fiber Builders Demo Meetup',
          'Seeded Phase 1 demo event: 2 CKB refundable deposit on Fiber testnet.',
          'Main Hall + Online Stream',
          startsAt,
          endsAt,
          '200000000',
        ],
      );
    }

    // Seed sample attendee registration if none exists for demo event
    const evRow = await pool.query<{ id: string; starts_at: Date; ends_at: Date }>(
      'SELECT id, starts_at, ends_at FROM events WHERE slug = $1',
      [eventSlug],
    );
    const ev = evRow.rows[0]!;
    const regCount = await pool.query<{ cnt: number }>(
      'SELECT COUNT(*)::int AS cnt FROM registrations WHERE event_id = $1',
      [ev.id],
    );
    if (regCount.rows[0]!.cnt === 0) {
      const regId = randomUUID();
      await pool.query(
        `INSERT INTO registrations (id, event_id, attendee_name, attendee_email, status, checkin_secret_nonce)
         VALUES ($1, $2, 'Amara (Seeded)', 'amara@example.com', 'REGISTERED', $3)`,
        [regId, ev.id, randomBytes(16).toString('hex')],
      );
      await pool.query(
        `INSERT INTO commitments (id, registration_id, state, event_starts_at, event_ends_at, grace_ends_at, cancel_cutoff_at, lock_window_closes_at)
         VALUES ($1, $2, 'INVITED_TO_LOCK', $3, $4, $5, $6, $4)`,
        [
          randomUUID(),
          regId,
          ev.starts_at,
          ev.ends_at,
          new Date(ev.ends_at.getTime() + 30 * 60_000),
          new Date(ev.starts_at.getTime() - 3600_000),
        ],
      );
    }

    console.log(`Seed complete: event=${eventSlug}`);
  } finally {
    await pool.end();
  }
}

await seed();
