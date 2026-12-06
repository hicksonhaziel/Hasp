import { randomBytes, randomUUID } from 'node:crypto';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import cors from '@fastify/cors';
import swagger from '@fastify/swagger';
import { seedDemoData, type DbPool } from '@hasp/db';
import {
  assignExperimentArm,
  hashReliabilitySubject,
  isDepositWaivedForAttendee,
  parseAssetAmount,
  validateEventCommitmentSettings,
} from '@hasp/engine';
import { ckbToShannons, type FiberClient, type HexString } from '@hasp/fiber-client';
import { z } from 'zod';
import {
  createStaffCheckinLink,
  loginSandboxDemoOrganiser,
  requestMagicLink,
  resolveSessionFromHeader,
  resolveStaffCheckinToken,
  SlidingWindowRateLimiter,
  verifyMagicLinkToken,
} from './auth.js';
import { createOrGetCkbAttestation } from './ckb-attestation.js';
import { CommitmentService } from './commitment-service.js';
import type { ApiConfig } from './config.js';
import { createMailTransporter, generateIcsEvent } from './mailer.js';
import {
  executeOrganiserPayout,
  getEventAnalytics,
  getKillSwitch,
  getOrganisationPayoutSummary,
  runReconciliation,
  setKillSwitch,
  snapshotNodesAndChannels,
} from './operations-service.js';
import {
  applyAppointmentCredit,
  cloneOrRecurEvent,
  executePolicySettlementPayouts,
  exportEventAttendeesCsv,
  getAttendeeDashboard,
  getExperimentComparison,
  getLiquidityReport,
  isFeatureFlagEnabled,
  listFeatureFlags,
  sendPostEventDigest,
  setFeatureFlag,
  updateAttendeePreferences,
} from './phase3-service.js';
import { handleTelegramWebhookUpdate, recordAndDispatchOpsAlert } from './telegram-bot.js';

const CreateEventSchema = z.object({
  organisationName: z.string().min(1).max(120).default('Hasp Community'),
  title: z.string().min(1).max(160),
  description: z.string().max(2000).default(''),
  eventType: z
    .enum(['in_person', 'online', 'cohort', 'meetup', 'workshop', 'appointment', 'series'])
    .default('in_person'),
  locationOrUrl: z.string().max(400).default(''),
  timezone: z.string().max(64).default('UTC'),
  startsAtIso: z.string().datetime(),
  endsAtIso: z.string().datetime(),
  capacity: z.number().int().positive().max(10_000).default(50),
  mode: z
    .enum(['confirm_to_lock', 'lock_at_rsvp', 'per_session', 'soft_gating', 'baseline_off'])
    .default('confirm_to_lock'),
  depositCkb: z.union([z.number().nonnegative(), z.string()]).default('2'),
  asset: z.enum(['CKB', 'HUSD', 'RUSD']).default('CKB'),
  lockWindowHours: z.number().int().min(1).max(168).default(36),
  graceMinutes: z.number().int().min(0).max(240).default(30),
  cancelCutoffHours: z.number().int().min(0).max(168).default(2),
  forfeitPolicy: z.enum(['organiser', 'kickback', 'donation', 'split']).default('organiser'),
  forfeitSplitJson: z
    .object({
      organiserPct: z.number().int().min(0).max(100),
      kickbackPct: z.number().int().min(0).max(100),
      donationPct: z.number().int().min(0).max(100),
    })
    .optional(),
  donationDestination: z.string().max(240).optional(),
  waiverMinShows: z.number().int().min(1).max(100).nullable().optional(),
  recurrenceRule: z.enum(['none', 'weekly', 'biweekly', 'monthly']).default('none'),
  shardChannelCount: z.number().int().min(1).max(16).default(1),
  creditTowardBill: z.boolean().default(false),
  experimentEnabled: z.boolean().default(false),
});

const RsvpSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email().optional(),
  telegramHandle: z.string().min(2).max(64).optional(),
});

const CheckinSchema = z.object({
  method: z.enum(['venue_qr', 'staff_scan', 'manual_override', 'online_code']).default('manual_override'),
  venueToken: z.string().optional(),
  personalToken: z.string().optional(),
  onlineCode: z.string().optional(),
  overrideReason: z.string().optional(),
  staffId: z.string().default('organiser-console'),
  softSignals: z.record(z.unknown()).optional(),
});

const ForfeitSchema = z.object({
  reason: z.string().optional(),
  actorId: z.string().default('organiser-console'),
});

const ForgiveSchema = z.object({
  reason: z.string().min(3),
  actorId: z.string().default('organiser-console'),
});

const MagicLinkSchema = z.object({
  email: z.string().email(),
});

const VerifyTokenSchema = z.object({
  token: z.string().min(8),
});

const PayoutSchema = z.object({
  organisationId: z.string().uuid().optional(),
  eventId: z.string().uuid().optional(),
  destinationInvoice: z.string().optional(),
  sandboxPayout: z.boolean().default(false),
  amountCkb: z.string().optional(),
});

const KillSwitchSchema = z.object({
  enabled: z.boolean(),
  reason: z.string().max(240).default(''),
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
  rateLimiter: SlidingWindowRateLimiter;
}> {
  const app = Fastify({ logger: true });
  await app.register(cors, { origin: true });
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'Hasp Commitment API',
        version: '0.2.0',
        description:
          'Refundable attendance commitment deposits built on Nervos Fiber Network hold invoices.',
      },
    },
  });

  const mailer = createMailTransporter(deps.config);
  const service = new CommitmentService(
    deps.pool,
    deps.organiserNode,
    deps.attendeeSandboxNode,
    deps.config,
    mailer,
    deps.hubNode,
  );
  const rateLimiter = new SlidingWindowRateLimiter();

  function enforceRateLimit(
    req: FastifyRequest,
    reply: FastifyReply,
    bucket: string,
    limit: number,
    windowMs = 60_000,
  ): boolean {
    const res = rateLimiter.check(`${bucket}:${req.ip}`, limit, windowMs);
    if (!res.allowed) {
      reply.header('Retry-After', String(res.retryAfterSeconds));
      void reply.status(429).send({
        error: `Too many requests; retry in ${res.retryAfterSeconds}s`,
      });
      return false;
    }
    return true;
  }

  async function requireFinancialOrganiserAccess(
    req: FastifyRequest,
    reply: FastifyReply,
  ): Promise<{ actorId: string } | null> {
    const staffTokenHeader = req.headers['x-hasp-staff-token'] as string | undefined;
    if (staffTokenHeader) {
      void reply.status(403).send({
        error: 'Check-in staff role cannot perform financial settlements, payouts, or cancellations.',
      });
      return null;
    }

    const sessionHeader =
      (req.headers['x-hasp-session'] as string | undefined) ?? req.headers.authorization;
    if (sessionHeader) {
      const user = await resolveSessionFromHeader({
        pool: deps.pool,
        config: deps.config,
        headerToken: sessionHeader,
      });
      if (!user) {
        void reply.status(401).send({ error: 'Invalid or expired organiser session' });
        return null;
      }
      if (user.role === 'checkin_staff') {
        void reply.status(403).send({ error: 'Role checkin_staff lacks financial privileges' });
        return null;
      }
      return { actorId: user.email };
    }

    if (!deps.config.enableSandboxAuth) {
      void reply.status(401).send({ error: 'Organiser authentication required' });
      return null;
    }

    return { actorId: 'organiser-console' };
  }

  app.get('/openapi.json', async () => app.swagger());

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

  // --- P2-01: Magic link auth, session & scoped check-in staff role ---
  app.post('/api/auth/magic-link', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'magic-link', 10, 60_000)) return;
    const parsed = MagicLinkSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    const res = await requestMagicLink({
      pool: deps.pool,
      config: deps.config,
      mailer,
      email: parsed.data.email,
    });
    return res;
  });

  app.post('/api/auth/verify', async (req, reply) => {
    const parsed = VerifyTokenSchema.safeParse(req.body);
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    try {
      return await verifyMagicLinkToken({
        pool: deps.pool,
        config: deps.config,
        rawToken: parsed.data.token,
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/auth/sandbox-login', async (_req, reply) => {
    if (!deps.config.enableSandboxAuth) {
      return reply.status(403).send({ error: 'Sandbox auth disabled' });
    }
    return loginSandboxDemoOrganiser({ pool: deps.pool, config: deps.config });
  });

  app.get('/api/auth/session', async (req) => {
    const headerToken =
      (req.headers['x-hasp-session'] as string | undefined) ?? req.headers.authorization;
    const user = await resolveSessionFromHeader({
      pool: deps.pool,
      config: deps.config,
      headerToken,
    });
    return { authenticated: Boolean(user), user };
  });

  app.post('/api/auth/logout', async (req) => {
    const headerToken =
      (req.headers['x-hasp-session'] as string | undefined) ?? req.headers.authorization;
    if (headerToken) {
      const user = await resolveSessionFromHeader({
        pool: deps.pool,
        config: deps.config,
        headerToken,
      });
      if (user) {
        await deps.pool.query('DELETE FROM user_sessions WHERE user_id = $1', [user.id]);
      }
    }
    return { loggedOut: true };
  });

  app.get('/api/staff/resolve', async (req, reply) => {
    const token =
      (req.headers['x-hasp-staff-token'] as string | undefined) ??
      ((req.query as { token?: string }).token ?? '');
    const resolved = await resolveStaffCheckinToken({
      pool: deps.pool,
      config: deps.config,
      staffToken: token,
    });
    if (!resolved) return reply.status(404).send({ error: 'Invalid or expired staff check-in link' });
    const ev = await deps.pool.query<{ slug: string; title: string }>(
      'SELECT slug, title FROM events WHERE id = $1',
      [resolved.eventId],
    );
    if (!ev.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    return { ...resolved, eventSlug: ev.rows[0].slug, eventTitle: ev.rows[0].title };
  });

  // --- P2-02 & P2-03: Events, creation validation, public directory & ICS ---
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
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;

    const parsed = CreateEventSchema.safeParse(req.body);
    if (!parsed.success) {
      return reply.status(400).send({ error: parsed.error.flatten() });
    }
    const body = parsed.data;
    const startsAt = new Date(body.startsAtIso);
    const endsAt = new Date(body.endsAtIso);
    const depositShannons =
      body.asset === 'CKB' ? ckbToShannons(body.depositCkb) : parseAssetAmount(body.depositCkb, body.asset);

    if (body.forfeitPolicy === 'split') {
      const sp = body.forfeitSplitJson;
      if (!sp || sp.organiserPct + sp.kickbackPct + sp.donationPct !== 100) {
        return reply.status(400).send({
          error: 'Split percentages must be provided and sum to 100%.',
        });
      }
    }

    const validation = validateEventCommitmentSettings({
      startsAtMs: startsAt.getTime(),
      endsAtMs: endsAt.getTime(),
      nowMs: Date.now(),
      mode: body.mode,
      depositShannons,
      lockWindowHours: body.lockWindowHours,
      graceMinutes: body.graceMinutes,
      cancelCutoffHours: body.cancelCutoffHours,
      maxProvenHoldMs: deps.config.provenMaxHoldDeltaMs,
    });
    if (!validation.valid) {
      return reply.status(400).send({ error: validation.errors.join(' ') });
    }

    const orgId = randomUUID();
    const orgSlug = `${body.organisationName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${orgId.slice(0, 6)}`;
    await deps.pool.query(
      `INSERT INTO organisations (id, slug, name, accent_color) VALUES ($1, $2, $3, '#9EB3F7')`,
      [orgId, orgSlug, body.organisationName],
    );

    const eventId = randomUUID();
    const slug = `${body.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${eventId.slice(0, 6)}`;

    await deps.pool.query(
      `INSERT INTO events
       (id, organisation_id, slug, title, description, event_type, location_or_url, timezone, starts_at, ends_at, capacity, mode, deposit_amount_shannons, asset, lock_window_hours, grace_minutes, cancel_cutoff_hours, forfeit_policy, forfeit_split_json, donation_destination, waiver_min_shows, recurrence_rule, shard_channel_count, credit_toward_bill, experiment_enabled)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19::jsonb, $20, $21, $22, $23, $24, $25)`,
      [
        eventId,
        orgId,
        slug,
        body.title,
        body.description,
        body.eventType,
        body.locationOrUrl,
        body.timezone,
        startsAt,
        endsAt,
        body.capacity,
        body.mode,
        depositShannons.toString(),
        body.asset,
        body.lockWindowHours,
        body.graceMinutes,
        body.cancelCutoffHours,
        body.forfeitPolicy,
        JSON.stringify(body.forfeitSplitJson ?? {}),
        body.donationDestination ?? '',
        body.waiverMinShows ?? null,
        body.recurrenceRule,
        body.shardChannelCount,
        body.creditTowardBill,
        body.experimentEnabled,
      ],
    );

    const created = await deps.pool.query('SELECT * FROM events WHERE id = $1', [eventId]);
    return reply.status(201).send({
      event: created.rows[0],
      warnings: validation.warnings,
    });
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

  app.get('/api/events/:slug/calendar.ics', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{
      id: string;
      slug: string;
      title: string;
      description: string;
      location_or_url: string;
      starts_at: Date;
      ends_at: Date;
    }>('SELECT * FROM events WHERE slug = $1', [slug]);
    const ev = evRes.rows[0];
    if (!ev) return reply.status(404).send({ error: 'Event not found' });

    const ics = generateIcsEvent({
      uid: ev.id,
      title: ev.title,
      description: ev.description,
      location: ev.location_or_url || 'Online',
      startsAt: ev.starts_at,
      endsAt: ev.ends_at,
      url: `${deps.config.publicWebUrl}/events/${ev.slug}`,
    });
    reply.header('Content-Type', 'text/calendar; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${ev.slug}.ics"`);
    return ics;
  });

  app.post('/api/events/:slug/rsvp', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'rsvp', 30, 60_000)) return;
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
        status: string;
        capacity: number;
        starts_at: Date;
        ends_at: Date;
        lock_window_hours: number;
        grace_minutes: number;
        cancel_cutoff_hours: number;
        mode: string;
        experiment_enabled: boolean;
        experiment_deposit_ratio: string;
        waiver_min_shows: number | null;
      }>('SELECT * FROM events WHERE slug = $1 FOR UPDATE', [slug]);
      const ev = evRes.rows[0];
      if (!ev) {
        await client.query('ROLLBACK');
        return reply.status(404).send({ error: 'Event not found' });
      }
      if (ev.status !== 'published') {
        await client.query('ROLLBACK');
        return reply.status(400).send({ error: `Event is ${ev.status} and not accepting RSVPs` });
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

      const ident = parsed.data.email?.trim().toLowerCase() || parsed.data.telegramHandle?.trim().toLowerCase() || '';
      const expFlagEnabled = await isFeatureFlagEnabled(deps.pool, 'experiment_mode', true).catch(() => true);
      const experimentArm =
        ev.experiment_enabled && expFlagEnabled
          ? assignExperimentArm({
              seedKey: `${ev.id}:${ident}`,
              depositRatio: Number(ev.experiment_deposit_ratio ?? 0.5),
            })
          : null;

      let depositWaived = false;
      let waiverReason: string | null = null;
      const waiverEnabled = await isFeatureFlagEnabled(deps.pool, 'reliability_waivers', true).catch(() => true);
      if (waiverEnabled && ev.waiver_min_shows && ident) {
        const rel = await client.query<{ shows_count: number; noshows_count: number; opted_out: boolean }>(
          'SELECT shows_count, noshows_count, opted_out FROM reliability WHERE subject_hash = $1',
          [hashReliabilitySubject(ident)],
        );
        if (rel.rows[0]) {
          const check = isDepositWaivedForAttendee({
            showsCount: rel.rows[0].shows_count,
            noshowsCount: rel.rows[0].noshows_count,
            optedOut: rel.rows[0].opted_out,
            waiverMinShows: ev.waiver_min_shows,
          });
          depositWaived = check.waived;
          waiverReason = check.reason ?? null;
        }
      }

      const regId = randomUUID();
      const nonce = randomBytes(16).toString('hex');
      await client.query(
        `INSERT INTO registrations (id, event_id, attendee_name, attendee_email, telegram_handle, status, waitlist_position, checkin_secret_nonce, experiment_arm, deposit_waived, waiver_reason)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          regId,
          ev.id,
          parsed.data.name,
          parsed.data.email ?? null,
          parsed.data.telegramHandle ?? null,
          registrationStatus,
          waitlistPos,
          nonce,
          experimentArm,
          depositWaived,
          waiverReason,
        ],
      );

      if (experimentArm) {
        await client.query(
          `INSERT INTO experiments (id, event_id, registration_id, arm) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING`,
          [randomUUID(), ev.id, regId, experimentArm],
        );
      }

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
        experimentArm !== 'reminder_only' &&
        !depositWaived &&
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

    await service
      .notifyCommitmentLifecycle(
        commitmentId,
        registrationStatus === 'WAITLISTED' ? 'waitlist_joined' : 'rsvp_confirmation',
      )
      .catch(() => undefined);

    const cmt = await deps.pool.query('SELECT * FROM commitments WHERE id = $1', [commitmentId]);
    return reply.status(201).send({
      registrationStatus,
      commitment: cmt.rows[0],
    });
  });

  app.get('/api/events/:slug/attendees', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const { q, state } = req.query as { q?: string; state?: string };
    const evRes = await deps.pool.query(
      'SELECT id, organisation_id, title, status, grace_minutes, starts_at, ends_at FROM events WHERE slug = $1',
      [slug],
    );
    const ev = evRes.rows[0];
    if (!ev) return reply.status(404).send({ error: 'Event not found' });

    const conds: string[] = ['r.event_id = $1'];
    const params: unknown[] = [ev.id];
    if (state && state !== 'ALL') {
      params.push(state);
      conds.push(`c.state = $${params.length}`);
    }
    if (q?.trim()) {
      params.push(`%${q.trim().toLowerCase()}%`);
      conds.push(
        `(LOWER(r.attendee_name) LIKE $${params.length} OR LOWER(COALESCE(r.attendee_email,'')) LIKE $${params.length})`,
      );
    }

    const rows = await deps.pool.query(
      `SELECT r.id AS registration_id, r.attendee_name, r.attendee_email, r.telegram_handle,
              r.status AS registration_status, r.waitlist_position, r.claim_expires_at,
              c.id AS commitment_id, c.state AS commitment_state, c.payment_hash,
              c.grace_ends_at, c.invoice_expires_at, c.release_latency_ms, c.updated_at
       FROM registrations r
       JOIN commitments c ON c.registration_id = r.id
       WHERE ${conds.join(' AND ')}
       ORDER BY r.created_at ASC
       LIMIT 500`,
      params,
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

  app.post('/api/events/:slug/staff-links', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const label = ((req.body as { label?: string } | undefined)?.label ?? 'Door Staff').slice(0, 64);
    return createStaffCheckinLink({
      pool: deps.pool,
      config: deps.config,
      eventId: evRes.rows[0].id,
      label,
    });
  });

  app.post('/api/events/:slug/reminders', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    return service.sendBulkReminders(evRes.rows[0].id);
  });

  app.post('/api/events/:slug/checkin-batch', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });

    const body = req.body as {
      items?: Array<{
        commitmentId?: string;
        personalToken?: string;
        method?: 'staff_scan' | 'manual_override';
        overrideReason?: string;
      }>;
    };
    const results = [];
    for (const item of body.items ?? []) {
      let cmtId = item.commitmentId;
      if (!cmtId && item.personalToken?.startsWith('hasp1.')) {
        cmtId = item.personalToken.split('.')[1];
      }
      if (!cmtId) {
        results.push({ ok: false, error: 'Missing commitmentId/token' });
        continue;
      }
      try {
        const res = await service.checkInAndRelease({
          commitmentId: cmtId,
          method: item.method ?? (item.personalToken ? 'staff_scan' : 'manual_override'),
          personalToken: item.personalToken,
          overrideReason: item.overrideReason,
          actor: { kind: 'staff', id: 'offline-sync' },
        });
        results.push({ ok: true, ...res });
      } catch (err) {
        results.push({
          ok: false,
          commitmentId: cmtId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }
    return { processed: results.length, results };
  });

  app.post('/api/events/:slug/settle-noshows', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const reason = (req.body as { reason?: string } | undefined)?.reason;
    return service.batchSettleNoShows(
      evRes.rows[0].id,
      { kind: 'organiser', id: access.actorId },
      reason,
    );
  });

  app.post('/api/events/:slug/cancel', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [
      slug,
    ]);
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const reason = (req.body as { reason?: string } | undefined)?.reason;
    return service.cancelEventAndReleaseAll(
      evRes.rows[0].id,
      { kind: 'organiser', id: access.actorId },
      reason,
    );
  });

  app.get('/api/events/:slug/analytics', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const evRes = await deps.pool.query<{ id: string; organisation_id: string }>(
      'SELECT id, organisation_id FROM events WHERE slug = $1',
      [slug],
    );
    if (!evRes.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const [analytics, payouts, experimentComparison] = await Promise.all([
      getEventAnalytics(deps.pool, evRes.rows[0].id),
      getOrganisationPayoutSummary(deps.pool, evRes.rows[0].organisation_id),
      getExperimentComparison(deps.pool, evRes.rows[0].id),
    ]);
    return { analytics, payouts, experimentComparison };
  });

  // --- Commitments lifecycle & attendee endpoints ---
  app.get('/api/commitments/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const cmtRes = await deps.pool.query(
      `SELECT c.*, r.attendee_name, r.attendee_email, r.telegram_handle, r.status AS registration_status,
              r.waitlist_position, r.claim_expires_at, r.checkin_secret_nonce, r.event_id,
              r.experiment_arm, r.deposit_waived, r.waiver_reason, r.credit_applied_shannons,
              e.slug AS event_slug, e.title AS event_title, e.deposit_amount_shannons, e.asset,
              e.starts_at AS event_starts_at, e.ends_at AS event_ends_at, e.location_or_url,
              e.status AS event_status, e.grace_minutes, e.cancel_cutoff_hours, e.credit_toward_bill,
              e.online_checkin_code
       FROM commitments c
       JOIN registrations r ON r.id = c.registration_id
       JOIN events e ON e.id = r.event_id
       WHERE c.id = $1`,
      [id],
    );
    const row = cmtRes.rows[0] as
      | {
          id: string;
          event_id: string;
          checkin_secret_nonce: string;
          online_checkin_code?: string | null;
          [key: string]: unknown;
        }
      | undefined;
    if (!row) return reply.status(404).send({ error: 'Commitment not found' });

    const personalCheckinToken = service.generatePersonalQrToken(
      row.id,
      row.event_id,
      row.checkin_secret_nonce,
    );
    const {
      checkin_secret_nonce: _omitNonce,
      online_checkin_code: rawOnlineCode,
      ...safeCommitment
    } = row;

    const [invRes, auditRes, attRes] = await Promise.all([
      deps.pool.query(
        'SELECT payment_hash, invoice_address, amount_raw, asset, fiber_status, final_expiry_at, channel_ref FROM invoices WHERE commitment_id = $1',
        [id],
      ),
      deps.pool.query('SELECT * FROM audit_log WHERE commitment_id = $1 ORDER BY occurred_at ASC', [
        id,
      ]),
      deps.pool.query('SELECT * FROM ckb_attestations WHERE commitment_id = $1', [id]),
    ]);

    return {
      commitment: { ...safeCommitment, hasOnlineCode: Boolean(rawOnlineCode) },
      personalCheckinToken,
      invoice: invRes.rows[0] ?? null,
      auditLog: auditRes.rows,
      attestation: attRes.rows[0] ?? null,
    };
  });

  app.post('/api/commitments/:id/lock-invoice', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'lock-invoice', 20, 60_000)) return;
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
    if (!enforceRateLimit(req, reply, 'sandbox-pay', 20, 60_000)) return;
    const { id } = req.params as { id: string };
    try {
      return await service.sandboxPayHoldInvoice(id);
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/checkin', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'checkin', 40, 60_000)) return;
    const { id } = req.params as { id: string };
    const parsed = CheckinSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });

    try {
      return await service.checkInAndRelease({
        commitmentId: id,
        method: parsed.data.method,
        venueToken: parsed.data.venueToken,
        personalToken: parsed.data.personalToken,
        onlineCode: parsed.data.onlineCode,
        overrideReason: parsed.data.overrideReason,
        softSignals: parsed.data.softSignals,
        actor: {
          kind: parsed.data.method === 'venue_qr' || parsed.data.method === 'online_code' ? 'attendee' : 'staff',
          id: parsed.data.staffId,
        },
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/cancel-early', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return await service.cancelEarlyAndRelease(id, {
        kind: 'attendee',
        id: 'attendee-web',
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/drop-seat', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return await service.dropSeatAndPromote(id, {
        kind: 'attendee',
        id: 'attendee-web',
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/forgive', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { id } = req.params as { id: string };
    const parsed = ForgiveSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    try {
      return await service.forgiveNoShow(
        id,
        { kind: 'organiser', id: access.actorId },
        parsed.data.reason,
      );
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/forfeit', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { id } = req.params as { id: string };
    const parsed = ForfeitSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    try {
      return await service.forfeitNoShow(
        id,
        { kind: 'organiser', id: access.actorId },
        parsed.data.reason,
      );
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // --- P2-09: Organiser Balance & Real Fiber Payouts ---
  app.get('/api/organiser/payouts', async (req) => {
    const { orgId } = req.query as { orgId?: string };
    let resolvedOrgId = orgId;
    if (!resolvedOrgId) {
      const org = await deps.pool.query<{ id: string }>(
        'SELECT id FROM organisations ORDER BY created_at ASC LIMIT 1',
      );
      resolvedOrgId = org.rows[0]?.id;
    }
    if (!resolvedOrgId) {
      return {
        settledTotalRaw: '0',
        paidOutTotalRaw: '0',
        availableBalanceRaw: '0',
        forfeitedUnpaidIds: [],
        payouts: [],
      };
    }
    return getOrganisationPayoutSummary(deps.pool, resolvedOrgId);
  });

  app.post('/api/organiser/payouts', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const parsed = PayoutSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });

    let orgId = parsed.data.organisationId;
    if (!orgId) {
      const org = await deps.pool.query<{ id: string }>(
        'SELECT id FROM organisations ORDER BY created_at ASC LIMIT 1',
      );
      orgId = org.rows[0]?.id;
    }
    if (!orgId) return reply.status(404).send({ error: 'Organisation not found' });

    try {
      return await executeOrganiserPayout({
        pool: deps.pool,
        organiserNode: deps.organiserNode,
        attendeeSandboxNode: deps.attendeeSandboxNode,
        commitmentService: service,
        orgId,
        eventId: parsed.data.eventId,
        destinationInvoice: parsed.data.destinationInvoice,
        sandboxPayout: parsed.data.sandboxPayout,
        amountCkb: parsed.data.amountCkb,
        actor: { kind: 'organiser', id: access.actorId },
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // --- P2-12, P2-13, P2-15, P2-16: Notifications Preview, Admin Console & Judge Sandbox ---
  app.get('/api/notifications/preview', async () => {
    const res = await deps.pool.query(
      'SELECT id, channel, template, recipient, status, payload, created_at, sent_at FROM notifications ORDER BY created_at DESC LIMIT 30',
    );
    return { notifications: res.rows };
  });

  app.get('/api/admin/overview', async () => {
    const [topology, killSwitch, reconRuns, jobs, notificationsCount] = await Promise.all([
      snapshotNodesAndChannels(deps.pool, [
        { id: 'hub', label: 'Hasp Hub', rpcUrl: deps.config.hubRpcUrl, client: deps.hubNode },
        {
          id: 'organiser',
          label: 'Organiser / Settlement',
          rpcUrl: deps.config.organiserRpcUrl,
          client: deps.organiserNode,
        },
        {
          id: 'attendee-sandbox',
          label: 'Attendee Sandbox',
          rpcUrl: deps.config.attendeeSandboxRpcUrl,
          client: deps.attendeeSandboxNode,
        },
      ]),
      getKillSwitch(deps.pool),
      deps.pool.query('SELECT * FROM reconciliation_runs ORDER BY ran_at DESC LIMIT 10'),
      deps.pool.query('SELECT * FROM jobs ORDER BY created_at DESC LIMIT 20'),
      deps.pool.query<{ status: string; cnt: number }>(
        'SELECT status, COUNT(*)::int AS cnt FROM notifications GROUP BY status',
      ),
    ]);

    return {
      ...topology,
      killSwitch,
      reconciliationRuns: reconRuns.rows,
      recentJobs: jobs.rows,
      notificationCounts: notificationsCount.rows,
    };
  });

  app.post('/api/admin/reconcile', async () => {
    return runReconciliation(deps.pool, deps.organiserNode, Date.now());
  });

  app.post('/api/admin/kill-switch', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const parsed = KillSwitchSchema.safeParse(req.body ?? {});
    if (!parsed.success) return reply.status(400).send({ error: parsed.error.flatten() });
    return setKillSwitch(deps.pool, parsed.data.enabled, parsed.data.reason);
  });

  app.post('/api/admin/jobs/:id/retry', async (req) => {
    const { id } = req.params as { id: string };
    await deps.pool.query(
      `UPDATE jobs SET status = 'DONE', attempts = attempts + 1, last_error = NULL, updated_at = NOW() WHERE id = $1`,
      [id],
    );
    await service.runSchedulerTick();
    return { retried: true };
  });

  app.post('/api/sandbox/reset', async (_req, reply) => {
    try {
      // Cancel any Received sandbox invoices for fiber-demo-meetup cleanly on node so channels stay clear
      const openInv = await deps.pool.query<{ payment_hash: string }>(
        `SELECT i.payment_hash
         FROM invoices i
         JOIN commitments c ON c.id = i.commitment_id
         JOIN registrations r ON r.id = c.registration_id
         JOIN events e ON e.id = r.event_id
         WHERE e.slug = 'fiber-demo-meetup' AND i.fiber_status IN ('Open', 'Received')`,
      );
      for (const row of openInv.rows) {
        await deps.organiserNode
          .cancelInvoice({ payment_hash: row.payment_hash as HexString })
          .catch(() => undefined);
      }

      const seed = await seedDemoData(deps.pool, { resetDemoEvent: true });
      const auth = await loginSandboxDemoOrganiser({ pool: deps.pool, config: deps.config });
      return { reset: true, seed, demoSession: auth };
    } catch (err) {
      return reply.status(500).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  // --- Phase 3 Differentiators & Stretch Routes ---
  app.post('/api/events/:slug/online-code', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const requestedCode = (req.body as { code?: string } | undefined)?.code?.trim().toUpperCase();
    const code = requestedCode && requestedCode.length >= 3 ? requestedCode : `HASP-${randomBytes(2).toString('hex').toUpperCase()}`;
    const upd = await deps.pool.query(
      `UPDATE events SET online_checkin_code = $2, online_code_revealed_at = NOW(), updated_at = NOW() WHERE slug = $1 RETURNING id, slug, online_checkin_code, online_code_revealed_at`,
      [slug, code],
    );
    if (!upd.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    return upd.rows[0];
  });

  app.post('/api/commitments/:id/online-signal', async (req, reply) => {
    const { id } = req.params as { id: string };
    const { signal } = req.body as { signal?: 'join_click' | 'heartbeat' };
    const cmt = await deps.pool.query<{ registration_id: string }>('SELECT registration_id FROM commitments WHERE id = $1', [id]);
    if (!cmt.rows[0]) return reply.status(404).send({ error: 'Commitment not found' });
    if (signal === 'join_click') {
      await deps.pool.query('UPDATE registrations SET join_link_clicked_at = NOW(), updated_at = NOW() WHERE id = $1', [cmt.rows[0].registration_id]);
    } else {
      await deps.pool.query('UPDATE registrations SET last_heartbeat_at = NOW(), updated_at = NOW() WHERE id = $1', [cmt.rows[0].registration_id]);
    }
    return { recorded: true, signal: signal ?? 'heartbeat' };
  });

  app.post('/api/events/:slug/policy-payout', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const ev = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [slug]);
    if (!ev.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const donationInvoice = (req.body as { donationInvoice?: string } | undefined)?.donationInvoice;
    try {
      return await executePolicySettlementPayouts({
        pool: deps.pool,
        organiserNode: deps.organiserNode,
        attendeeSandboxNode: deps.attendeeSandboxNode,
        commitmentService: service,
        eventId: ev.rows[0].id,
        donationInvoice,
        actor: { kind: 'organiser', id: access.actorId },
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/apply-credit', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { id } = req.params as { id: string };
    const { billTotalCkb } = (req.body ?? {}) as { billTotalCkb?: string };
    try {
      const billRaw = ckbToShannons(billTotalCkb ?? '5').toString();
      return await applyAppointmentCredit(deps.pool, id, billRaw);
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/commitments/:id/attestation', async (req, reply) => {
    const { id } = req.params as { id: string };
    try {
      return await createOrGetCkbAttestation({
        pool: deps.pool,
        config: deps.config,
        commitmentId: id,
      });
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.post('/api/events/:slug/clone', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const body = (req.body ?? {}) as { shiftDays?: number; title?: string; asTemplate?: boolean };
    try {
      const cloned = await cloneOrRecurEvent({
        pool: deps.pool,
        sourceSlug: slug,
        shiftDays: body.shiftDays,
        titleOverride: body.title,
        asTemplate: body.asTemplate,
      });
      return reply.status(201).send(cloned);
    } catch (err) {
      return reply.status(400).send({ error: err instanceof Error ? err.message : String(err) });
    }
  });

  app.get('/api/events/:slug/export.csv', async (req, reply) => {
    const { slug } = req.params as { slug: string };
    const ev = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [slug]);
    if (!ev.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const csv = await exportEventAttendeesCsv(deps.pool, ev.rows[0].id);
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="${slug}-attendees.csv"`);
    return csv;
  });

  app.post('/api/events/:slug/digest', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { slug } = req.params as { slug: string };
    const ev = await deps.pool.query<{ id: string }>('SELECT id FROM events WHERE slug = $1', [slug]);
    if (!ev.rows[0]) return reply.status(404).send({ error: 'Event not found' });
    const analytics = await getEventAnalytics(deps.pool, ev.rows[0].id);
    const recipientEmail = (req.body as { email?: string } | undefined)?.email ?? access.actorId;
    return sendPostEventDigest({
      pool: deps.pool,
      mailer,
      config: deps.config,
      eventId: ev.rows[0].id,
      recipientEmail,
      summary: analytics,
    });
  });

  app.get('/api/organisations', async () => {
    const res = await deps.pool.query('SELECT * FROM organisations ORDER BY created_at ASC');
    return { organisations: res.rows };
  });

  app.patch('/api/organisations/:id/branding', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { id } = req.params as { id: string };
    const body = (req.body ?? {}) as {
      name?: string;
      accentColor?: string;
      logoUrl?: string;
      description?: string;
      websiteUrl?: string;
      payoutDestination?: string;
    };
    const res = await deps.pool.query(
      `UPDATE organisations
       SET name = COALESCE($2, name),
           accent_color = COALESCE($3, accent_color),
           logo_url = COALESCE($4, logo_url),
           description = COALESCE($5, description),
           website_url = COALESCE($6, website_url),
           payout_destination = COALESCE($7, payout_destination),
           updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [id, body.name ?? null, body.accentColor ?? null, body.logoUrl ?? null, body.description ?? null, body.websiteUrl ?? null, body.payoutDestination ?? null],
    );
    if (!res.rows[0]) return reply.status(404).send({ error: 'Organisation not found' });
    return { organisation: res.rows[0] };
  });

  app.get('/api/organisations/:id/members', async (req) => {
    const { id } = req.params as { id: string };
    const res = await deps.pool.query(
      `SELECT m.id, m.role, m.created_at, u.email, u.display_name
       FROM memberships m
       JOIN users u ON u.id = m.user_id
       WHERE m.organisation_id = $1
       ORDER BY m.created_at ASC`,
      [id],
    );
    return { members: res.rows };
  });

  app.post('/api/organisations/:id/members', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const { id } = req.params as { id: string };
    const body = req.body as { email?: string; displayName?: string; role?: 'owner' | 'admin' | 'checkin_staff' };
    if (!body?.email) return reply.status(400).send({ error: 'email is required' });
    const email = body.email.trim().toLowerCase();
    const role = body.role ?? 'checkin_staff';
    let userRes = await deps.pool.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
    let userId = userRes.rows[0]?.id;
    if (!userId) {
      userId = randomUUID();
      await deps.pool.query('INSERT INTO users (id, email, display_name) VALUES ($1, $2, $3)', [
        userId,
        email,
        body.displayName ?? email.split('@')[0],
      ]);
    }
    await deps.pool.query(
      `INSERT INTO memberships (id, organisation_id, user_id, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (organisation_id, user_id) DO UPDATE SET role = $4`,
      [randomUUID(), id, userId, role],
    );
    return { saved: true, email, role };
  });

  app.get('/api/attendees/dashboard', async (req, reply) => {
    const { identifier } = req.query as { identifier?: string };
    if (!identifier?.trim()) {
      return reply.status(400).send({ error: 'identifier query param is required' });
    }
    return getAttendeeDashboard(deps.pool, identifier);
  });

  app.put('/api/attendees/preferences', async (req, reply) => {
    const body = req.body as {
      identifier?: string;
      emailEnabled?: boolean;
      telegramEnabled?: boolean;
      remindersEnabled?: boolean;
      digestEnabled?: boolean;
      reliabilityOptedOut?: boolean;
    };
    if (!body?.identifier?.trim()) {
      return reply.status(400).send({ error: 'identifier is required' });
    }
    return updateAttendeePreferences(deps.pool, {
      identifier: body.identifier,
      emailEnabled: body.emailEnabled,
      telegramEnabled: body.telegramEnabled,
      remindersEnabled: body.remindersEnabled,
      digestEnabled: body.digestEnabled,
      reliabilityOptedOut: body.reliabilityOptedOut,
    });
  });

  app.get('/api/status', async () => {
    const [topology, killSwitch, flags, reconRes, latencyRes] = await Promise.all([
      snapshotNodesAndChannels(deps.pool, [
        { id: 'hub', label: 'Hasp Hub', rpcUrl: deps.config.hubRpcUrl, client: deps.hubNode },
        { id: 'organiser', label: 'Organiser / Settlement', rpcUrl: deps.config.organiserRpcUrl, client: deps.organiserNode },
        { id: 'attendee-sandbox', label: 'Attendee Sandbox', rpcUrl: deps.config.attendeeSandboxRpcUrl, client: deps.attendeeSandboxNode },
      ]),
      getKillSwitch(deps.pool),
      listFeatureFlags(deps.pool),
      deps.pool.query('SELECT ran_at, checked_commitments, drift_count FROM reconciliation_runs ORDER BY ran_at DESC LIMIT 1'),
      deps.pool.query<{ avg_ms: string | null; cnt: number }>(
        `SELECT ROUND(AVG(release_latency_ms))::text AS avg_ms, COUNT(*)::int AS cnt FROM commitments WHERE release_latency_ms IS NOT NULL`,
      ),
    ]);
    return {
      status: topology.nodes.every((n) => n.healthy) && !killSwitch.enabled ? 'operational' : 'degraded',
      nodes: topology.nodes,
      channelsCount: topology.channels.length,
      killSwitch,
      featureFlags: flags,
      latestReconciliation: reconRes.rows[0] ?? null,
      releaseStats: latencyRes.rows[0] ?? { avg_ms: null, cnt: 0 },
    };
  });

  app.get('/api/admin/liquidity', async () => {
    return getLiquidityReport([
      { id: 'hub', label: 'Hasp Hub', client: deps.hubNode },
      { id: 'organiser', label: 'Organiser / Settlement', client: deps.organiserNode },
      { id: 'attendee-sandbox', label: 'Attendee Sandbox', client: deps.attendeeSandboxNode },
    ]);
  });

  app.get('/api/admin/flags', async () => ({ flags: await listFeatureFlags(deps.pool) }));

  app.post('/api/admin/flags', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const body = req.body as { key?: string; enabled?: boolean; description?: string };
    if (!body?.key || typeof body.enabled !== 'boolean') {
      return reply.status(400).send({ error: 'key and boolean enabled are required' });
    }
    return setFeatureFlag(deps.pool, body.key, body.enabled, body.description);
  });

  app.get('/api/admin/alerts', async () => {
    const res = await deps.pool.query('SELECT * FROM ops_alerts ORDER BY created_at DESC LIMIT 25');
    return { alerts: res.rows };
  });

  app.post('/api/admin/alerts', async (req, reply) => {
    const access = await requireFinancialOrganiserAccess(req, reply);
    if (!access) return;
    const body = (req.body ?? {}) as { severity?: 'INFO' | 'WARN' | 'CRITICAL'; source?: string; message?: string };
    return recordAndDispatchOpsAlert({
      pool: deps.pool,
      config: deps.config,
      severity: body.severity ?? 'INFO',
      source: body.source ?? 'admin-console',
      message: body.message ?? 'Manual operational check alert',
    });
  });

  app.get('/api/telegram/status', async () => ({
    configured: Boolean(deps.config.telegramBotToken),
    username: deps.config.telegramBotUsername ?? null,
    linksCount: (await deps.pool.query<{ cnt: number }>('SELECT COUNT(*)::int AS cnt FROM telegram_links')).rows[0]?.cnt ?? 0,
  }));

  app.post('/api/telegram/webhook', async (req, reply) => {
    if (!enforceRateLimit(req, reply, 'telegram-webhook', 60, 60_000)) return;
    const update = (req.body ?? {}) as {
      update_id?: number;
      message?: { chat: { id: number | string }; from?: { id: number | string; username?: string; first_name?: string }; text?: string };
    };
    return handleTelegramWebhookUpdate({
      pool: deps.pool,
      config: deps.config,
      commitmentService: service,
      update,
    });
  });

  return { app, service, rateLimiter };
}
