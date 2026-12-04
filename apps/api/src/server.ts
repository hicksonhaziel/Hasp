import { randomBytes, randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import type { DbPool } from '@hasp/db';
import { z } from 'zod';
import { ckbToShannons, type FiberClient } from '@hasp/fiber-client';
import { CommitmentService } from './commitment-service.js';
import type { ApiConfig } from './config.js';

const CreateEventSchema = z.object({
  organisationName: z.string().min(1).max(120).default('Hasp Community'),
  title: z.string().min(1).max(160),
  description: z.string().max(2000).default(''),
  eventType: z.enum(['in_person', 'online', 'cohort']).default('in_person'),
  locationOrUrl: z.string().max(400).default(''),
  startsAtIso: z.string().datetime(),
  endsAtIso: z.string().datetime(),
  capacity: z.number().int().positive().max(10_000).default(50),
  mode: z
    .enum(['confirm_to_lock', 'lock_at_rsvp', 'per_session', 'soft_gating', 'baseline_off'])
    .default('confirm_to_lock'),
  depositCkb: z.union([z.number().nonnegative(), z.string()]).default('2'),
  lockWindowHours: z.number().int().min(1).max(168).default(36),
  graceMinutes: z.number().int().min(0).max(240).default(30),
  cancelCutoffHours: z.number().int().min(0).max(168).default(2),
});

const RsvpSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email().optional(),
  telegramHandle: z.string().min(2).max(64).optional(),
});

const CheckinSchema = z.object({
  method: z.enum(['venue_qr', 'staff_scan', 'manual_override']).default('manual_override'),
  venueToken: z.string().optional(),
  overrideReason: z.string().optional(),
  staffId: z.string().default('organiser-console'),
});

const ForfeitSchema = z.object({
  reason: z.string().optional(),
  actorId: z.string().default('organiser-console'),
});

export interface ServerDeps {
  pool: DbPool;
  hubNode: FiberClient;
  organiserNode: FiberClient;
  attendeeSandboxNode: FiberClient;
  config: ApiConfig;
}

export async function buildServer(deps: ServerDeps): Promise<{
  app: FastifyInstance;
  service: CommitmentService;
}> {
  const app = Fastify({ logger: true });
  await app.register(cors, { origin: true });
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Hasp Commitment API',
        version: '0.1.0',
        description: 'Refundable commitment deposits built on Nervos Fiber Network hold invoices.',
      },
    },
  });

  app.get('/openapi.json', async () => app.swagger());

  const service = new CommitmentService(
    deps.pool,
    deps.organiserNode,
    deps.attendeeSandboxNode,
    deps.config,
  );

  app.get('/health', async () => {
    await deps.pool.query('SELECT 1');
    const [hubInfo, orgInfo] = await Promise.all([
      deps.hubNode.nodeInfo(),
      deps.organiserNode.nodeInfo(),
    ]);
    return {
      ok: true,
      db: 'connected',
      nodes: {
        hub: { version: hubInfo.version, pubkey: hubInfo.pubkey },
        organiser: { version: orgInfo.version, pubkey: orgInfo.pubkey },
      },
    };
  });

  app.get('/api/events', async () => {
    const res = await deps.pool.query(
      `SELECT e.*, o.name AS organisation_name, o.slug AS organisation_slug,
              COUNT(r.id) FILTER (WHERE r.status IN ('REGISTERED','PROMOTED')) AS registered_count,
              COUNT(r.id) FILTER (WHERE r.status = 'WAITLISTED') AS waitlisted_count
       FROM events e
       JOIN organisations o ON o.id = e.organisation_id
       LEFT JOIN registrations r ON r.event_id = e.id
       GROUP BY e.id, o.name, o.slug
       ORDER BY e.starts_at ASC`,
    );
    return { events: res.rows };
  });

  app.post('/api/events', async (req, reply) => {
    const parsed = CreateEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const body = parsed.data;
    const startsAt = new Date(body.startsAtIso);
    const endsAt = new Date(body.endsAtIso);
    if (endsAt <= startsAt) {
      return reply.status(400).send({ error: 'endsAtIso must be after startsAtIso' });
    }

    const orgId = randomUUID();
    const orgSlug = `${body.organisationName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${orgId.slice(0, 6)}`;
    await deps.pool.query(
      `INSERT INTO organisations (id, slug, name) VALUES ($1, $2, $3)`,
      [orgId, orgSlug, body.organisationName],
    );

    const eventId = randomUUID();
    const slug = `${body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${eventId.slice(0, 6)}`;
    const depositShannons = ckbToShannons(body.depositCkb);

    await deps.pool.query(
      `INSERT INTO events
       (id, organisation_id, slug, title, description, event_type, location_or_url, starts_at, ends_at, capacity, mode, deposit_amount_shannons, asset, lock_window_hours, grace_minutes, cancel_cutoff_hours)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'CKB', $13, $14, $15)`,
      [
        eventId,
        orgId,
        slug,
        body.title,
        body.description,
        body.eventType,
        body.locationOrUrl,
        startsAt,
        endsAt,
        body.capacity,
        body.mode,
        depositShannons.toString(),
        body.lockWindowHours,
        body.graceMinutes,
        body.cancelCutoffHours,
      ],
    );

    const created = await deps.pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
    return reply.status(201).send({ event: created.rows[0] });
  });

  app.get('/api/events/:slug', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query(
      `SELECT e.*, o.name AS organisation_name
       FROM events e
       JOIN organisations o ON o.id = e.organisation_id
       WHERE e.slug = $1`,
      [slug],
    );
    const event = evRes.rows[0];
    if (!event) return reply.status(404).send({ error: 'Event not found' });

    const countsRes = await deps.pool.query(
      `SELECT
         COUNT(*) FILTER (WHERE status IN ('REGISTERED','PROMOTED'))::int AS registered_count,
         COUNT(*) FILTER (WHERE status = 'WAITLISTED')::int AS waitlisted_count
       FROM registrations WHERE event_id = $1`,
      [event.id],
    );
    return { event, counts: countsRes.rows[0] };
  });

  app.post('/api/events/:slug/rsvp', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const parsed = RsvpSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    if (!parsed.data.email && !parsed.data.telegramHandle) {
      return reply.status(400).send({ error: 'Either email or telegramHandle is required' });
    }

    const client = await deps.pool.connect();
    let commitmentId: string;
    let registrationStatus: 'REGISTERED' | 'WAITLISTED';
    let shouldInviteImmediately = false;

    try {
      await client.query('BEGIN');
      const evRes = await client.query<{
        id: string;
        capacity: number;
        starts_at: Date;
        ends_at: Date;
        lock_window_hours: number;
        grace_minutes: number;
        cancel_cutoff_hours: number;
        mode: string;
      }>('SELECT * FROM events WHERE slug = $1 FOR UPDATE', [slug]);
      const ev = evRes.rows[0];
      if (!ev) {
        await client.query('ROLLBACK');
        return reply.status(404).send({ error: 'Event not found' });
      }

      const activeRes = await client.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM registrations
         WHERE event_id = $1 AND status IN ('REGISTERED', 'PROMOTED')`,
        [ev.id],
      );
      const isFull = activeRes.rows[0]!.cnt >= ev.capacity;
      registrationStatus = isFull ? 'WAITLISTED' : 'REGISTERED';

      let waitlistPos: number | null = null;
      if (isFull) {
        const wlRes = await client.query<{ cnt: number }>(
          `SELECT COUNT(*)::int AS cnt FROM registrations WHERE event_id = $1 AND status = 'WAITLISTED'`,
          [ev.id],
        );
        waitlistPos = wlRes.rows[0]!.cnt + 1;
      }

      const regId = randomUUID();
      const nonce = randomBytes(16).toString('hex');
      await client.query(
        `INSERT INTO registrations (id, event_id, attendee_name, attendee_email, telegram_handle, status, waitlist_position, checkin_secret_nonce)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          regId,
          ev.id,
          parsed.data.name,
          parsed.data.email ?? null,
          parsed.data.telegramHandle ?? null,
          registrationStatus,
          waitlistPos,
          nonce,
        ],
      );

      commitmentId = randomUUID();
      const graceEndsAt = new Date(ev.ends_at.getTime() + ev.grace_minutes * 60_000);
      const cancelCutoffAt = new Date(ev.starts_at.getTime() - ev.cancel_cutoff_hours * 3600_000);
      const lockWindowClosesAt = ev.ends_at;
      const initialState = isFull ? 'WAITLISTED' : 'REGISTERED';

      await client.query(
        `INSERT INTO commitments
         (id, registration_id, state, event_starts_at, event_ends_at, grace_ends_at, cancel_cutoff_at, lock_window_closes_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          commitmentId,
          regId,
          initialState,
          ev.starts_at,
          ev.ends_at,
          graceEndsAt,
          cancelCutoffAt,
          lockWindowClosesAt,
        ],
      );

      await client.query('COMMIT');

      const lockWindowOpensAtMs = ev.starts_at.getTime() - ev.lock_window_hours * 3600_000;
      shouldInviteImmediately =
        !isFull &&
        ev.mode !== 'baseline_off' &&
        (ev.mode === 'lock_at_rsvp' || Date.now() >= lockWindowOpensAtMs);
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    if (shouldInviteImmediately) {
      await service.applyTransition(commitmentId, {
        action: 'INVITE_TO_LOCK',
        idempotencyKey: `rsvp-invite:${commitmentId}`,
        actor: { kind: 'system', id: 'rsvp-flow' },
        nowMs: Date.now(),
      });
    }

    const cmt = await deps.pool.query('SELECT * FROM commitments WHERE id = $1', [commitmentId]);
    return reply.status(201).send({
      registrationStatus,
      commitment: cmt.rows[0],
    });
  });

  app.get('/api/events/:slug/attendees', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query('SELECT id, title FROM events WHERE slug = $1', [slug]);
    const ev = evRes.rows[0];
    if (!ev) return reply.status(404).send({ error: 'Event not found' });

    const rows = await deps.pool.query(
      `SELECT r.id AS registration_id, r.attendee_name, r.attendee_email, r.telegram_handle,
              r.status AS registration_status, r.waitlist_position,
              c.id AS commitment_id, c.state AS commitment_state, c.payment_hash,
              c.release_latency_ms, c.updated_at
       FROM registrations r
       JOIN commitments c ON c.registration_id = r.id
       WHERE r.event_id = $1
       ORDER BY r.created_at ASC`,
      [ev.id],
    );
    return { event: ev, attendees: rows.rows };
  });

  app.get('/api/events/:slug/venue-qr', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    return service.generateVenueQrToken(evRes.rows[0].id);
  });

  app.get('/api/commitments/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const cmtRes = await deps.pool.query(
      `SELECT c.*, r.attendee_name, r.attendee_email, r.status AS registration_status,
              e.slug AS event_slug, e.title AS event_title, e.deposit_amount_shannons, e.asset,
              e.starts_at AS event_starts_at, e.ends_at AS event_ends_at, e.location_or_url
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       WHERE c.id = $1`,
      [id],
    );
    if (!cmtRes.rows[0]) return reply.status(404).send({ error: 'Commitment not found' });

    const [invRes, auditRes] = await Promise.all([
      deps.pool.query(
        'SELECT payment_hash, invoice_address, amount_raw, asset, fiber_status, final_expiry_at FROM invoices WHERE commitment_id = $1',
        [id],
      ),
      deps.pool.query('SELECT * FROM audit_log WHERE commitment_id = $1 ORDER BY occurred_at ASC', [
        id,
      ]),
    ]);

    return {
      commitment: cmtRes.rows[0],
      invoice: invRes.rows[0] ?? null,
      auditLog: auditRes.rows,
    };
  });

  app.post('/api/commitments/:id/lock-invoice', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const invoice = await service.createOrGetLockInvoice(id, {
        kind: 'attendee',
        id: 'attendee-web',
      });
      return { invoice };
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/sync', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const updated = await service.syncInvoiceState(id);
      return { synced: true, commitment: updated };
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/sandbox-pay', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const result = await service.sandboxPayHoldInvoice(id);
      return result;
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/checkin', async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = CheckinSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });

    try {
      const res = await service.checkInAndRelease({
        commitmentId: id,
        method: parsed.data.method,
        venueToken: parsed.data.venueToken,
        overrideReason: parsed.data.overrideReason,
        actor: {
          kind: parsed.data.method === 'venue_qr' ? 'attendee' : 'staff',
          id: parsed.data.staffId,
        },
      });
      return res;
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/cancel-early', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      const res = await service.cancelEarlyAndRelease(id, {
        kind: 'attendee',
        id: 'attendee-web',
      });
      return res;
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/forfeit', async (req, reply) => {
    const { id } = req.params as { id: string };
    const parsed = ForfeitSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    try {
      const res = await service.forfeitNoShow(
        id,
        { kind: 'organiser', id: parsed.data.actorId },
        parsed.data.reason,
      );
      return res;
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  return { app, service };
}
