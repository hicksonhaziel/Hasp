import { randomBytes, randomUUID } from 'node:crypto';
import type pg from 'pg';

export interface SeedResult {
  orgId: string;
  orgSlug: string;
  eventId: string;
  eventSlug: string;
  ownerUserId: string;
  ownerEmail: string;
}

/**
 * Idempotently ensure the seeded demo organisation, owner user, upcoming event (`fiber-demo-meetup`),
 * sample attendee, and ops kill-switch default exist (`P1-01` / `P2-16`).
 */
export async function seedDemoData(pool: pg.Pool, opts?: { resetDemoEvent?: boolean }): Promise<SeedResult> {
  const orgSlug = 'hasp-demo-org';
  const existingOrg = await pool.query<{ id: string }>(
    'SELECT id FROM organisations WHERE slug = $1',
    [orgSlug],
  );
  const orgId = existingOrg.rows[0]?.id ?? randomUUID();
  if (!existingOrg.rows[0]) {
    await pool.query(
      'INSERT INTO organisations (id, slug, name, accent_color) VALUES ($1, $2, $3, $4)',
      [orgId, orgSlug, 'Hasp Demo Collective', '#9EB3F7'],
    );
  }

  const ownerEmail = 'organiser@hasp.local';
  const existingUser = await pool.query<{ id: string }>(
    'SELECT id FROM users WHERE email = $1',
    [ownerEmail],
  );
  const ownerUserId = existingUser.rows[0]?.id ?? randomUUID();
  if (!existingUser.rows[0]) {
    await pool.query(
      'INSERT INTO users (id, email, display_name) VALUES ($1, $2, $3)',
      [ownerUserId, ownerEmail, 'Amara (Demo Organiser)'],
    );
  }
  await pool.query(
    `INSERT INTO memberships (id, organisation_id, user_id, role)
     VALUES ($1, $2, $3, 'owner')
     ON CONFLICT (organisation_id, user_id) DO NOTHING`,
    [randomUUID(), orgId, ownerUserId],
  );

  await pool.query(
    `INSERT INTO ops_settings (key, value)
     VALUES ('kill_switch', '{"enabled": false, "reason": ""}'::jsonb)
     ON CONFLICT (key) DO NOTHING`,
  );

  const defaultFlags: Array<[string, boolean, string]> = [
    ['experiment_mode', true, 'Live 50/50 A/B experiment arm randomisation on enabled events (ORG-16)'],
    ['telegram_bot', true, 'Telegram bot commands and proactive lock prompts (COM-02)'],
    ['kickback_policies', true, 'Kickback, donation, split, and credit-toward-bill policies (POL-02..05)'],
    ['reliability_waivers', true, 'Privacy-preserving attendee reliability tiers and trusted waivers (REL-01..03)'],
    ['ckb_attestation', true, 'Off-chain attendance record referencing a CKB tip (CHK-07 / REL-04)'],
    ['channel_sharding', true, 'Multi-channel hold sharding above 30 concurrent locks (ENG-11)'],
    ['rusd_deposits', true, 'Testnet RUSD UDT deposit configuration (ENG-16 / Spike S9; awaiting upstream RUSD faucet)'],
  ];
  for (const [key, enabled, description] of defaultFlags) {
    await pool.query(
      `INSERT INTO feature_flags (key, enabled, description)
       VALUES ($1, $2, $3)
       ON CONFLICT (key) DO NOTHING`,
      [key, enabled, description],
    );
  }

  const eventSlug = 'fiber-demo-meetup';
  if (opts?.resetDemoEvent) {
    await pool.query(
      `DELETE FROM events e WHERE e.slug=$1 AND e.organisation_id=$2 AND e.is_demo
       AND NOT EXISTS (
         SELECT 1 FROM registrations r JOIN commitments c ON c.registration_id=r.id
         LEFT JOIN invoices i ON i.commitment_id=c.id WHERE r.event_id=e.id
         AND (c.state IN ('LOCKED','LOCK_PENDING','RELEASING','NO_SHOW','SETTLING','CANCELLED_EARLY','CHECKED_IN','DISPUTED')
           OR i.fiber_status IN ('Open','Received'))
       )`,[eventSlug,orgId],
    );
  }

  const existingEv = await pool.query<{ id: string }>(
    'SELECT id FROM events WHERE slug = $1',
    [eventSlug],
  );
  if(existingEv.rows[0] && opts?.resetDemoEvent)throw new Error('Resolve open deposits before resetting the demo.');
  if(existingEv.rows[0] && !(await pool.query(
    'SELECT 1 FROM events WHERE id=$1 AND organisation_id=$2 AND is_demo',[existingEv.rows[0].id,orgId],
  )).rowCount)throw new Error('The demo event name is in use.');
  const now = Date.now();
  const startsAt = new Date(now + 4 * 3600_000);
  const endsAt = new Date(now + 6 * 3600_000);
  let eventId = existingEv.rows[0]?.id ?? randomUUID();

  if (!existingEv.rows[0]) {
    await pool.query(
      `INSERT INTO events
       (id, organisation_id, slug, title, description, event_type, location_or_url, starts_at, ends_at, capacity, mode, deposit_amount_shannons, asset, lock_window_hours, grace_minutes, cancel_cutoff_hours)
       VALUES ($1, $2, $3, $4, $5, 'in_person', $6, $7, $8, 50, 'confirm_to_lock', $9, 'HUSD', 36, 30, 1)`,
      [
        eventId,
        orgId,
        eventSlug,
        'Fiber Builders Demo Meetup',
        'Demo funds · 2 HUSD simulated testnet deposit. RSVP free, lock before start, scan in to unlock.',
        'Main Hall + Online Stream',
        startsAt,
        endsAt,
        '200000000',
      ],
    );
  }

  const regCount = await pool.query<{ cnt: number }>(
    'SELECT COUNT(*)::int AS cnt FROM registrations WHERE event_id = $1',
    [eventId],
  );
  if (regCount.rows[0]!.cnt === 0) {
    const regId = randomUUID();
    await pool.query(
      `INSERT INTO registrations (id, event_id, attendee_name, attendee_email, status, checkin_secret_nonce)
       VALUES ($1, $2, 'Dami (Seeded Attendee)', 'dami@example.com', 'REGISTERED', $3)`,
      [regId, eventId, randomBytes(16).toString('hex')],
    );
    await pool.query(
      `INSERT INTO commitments (id, registration_id, state, event_starts_at, event_ends_at, grace_ends_at, cancel_cutoff_at, lock_window_closes_at)
       VALUES ($1, $2, 'INVITED_TO_LOCK', $3, $4, $5, $6, $4)`,
      [
        randomUUID(),
        regId,
        startsAt,
        endsAt,
        new Date(endsAt.getTime() + 30 * 60_000),
        new Date(startsAt.getTime() - 3600_000),
      ],
    );
  }

  await pool.query("UPDATE events SET is_demo=TRUE WHERE id=$1", [eventId]);
  return { orgId, orgSlug, eventId, eventSlug, ownerUserId, ownerEmail };
}
